import { existsSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import {
  type BuiltTx,
  certificate,
  deserializeAddress,
  MeshWallet,
  proposal,
  TxBuilder,
  YaciProvider,
} from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { hasBundledBlueprint } from "./blueprint.js";
import { resolveNetwork, waitForTx, waitUntil } from "./node.js";
import {
  buildClose,
  buildDeposit,
  buildLaunchStep1,
  buildLaunchStep2,
  buildPublishReferenceScripts,
  buildVoteAndClaim,
  chainTime,
  closableVaults,
  estimatedRefund,
  fetchVault,
  type GovActionId,
  type ScrivenContext,
  verifyVault,
  MIN_RETENTION_MS,
} from "./scriven.js";

// Full vault life on a Yaci devnet with real Conway votes; skips without INDEXER_URL unless CARDANO_INIT_REQUIRE_DEVNET=1.

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}

const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();
const requireDevnet = (process.env.CARDANO_INIT_REQUIRE_DEVNET ?? "").trim() !== "";

if (requireDevnet && !canRun) {
  describe("Scriven on a Yaci devnet", () => {
    it("must run under CARDANO_INIT_REQUIRE_DEVNET", () => {
      throw new Error("No devnet or no bundled blueprint: cannot run the Scriven e2e test.");
    });
  });
}

const ADA = 1_000_000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function signAndSubmit(built: BuiltTx): Promise<string> {
  await built.sign();
  try {
    await built.submit();
  } catch (e) {
    const err = e as { details?: unknown; cause?: unknown };
    console.error("submit refused:", JSON.stringify(err.details ?? null, (_, v) => (typeof v === "bigint" ? v.toString() : v)), String(err.cause ?? ""));
    throw e;
  }
  return built.txHash;
}

async function poll<T>(fn: () => Promise<T>, ok: (v: T) => boolean, tries = 90): Promise<T> {
  let last!: T;
  for (let i = 0; i < tries; i++) {
    last = await fn();
    if (ok(last)) return last;
    await wait(1000);
  }
  throw new Error("timed out waiting for the devnet");
}

async function freshWallet(provider: YaciProvider, topups: string[]) {
  const brewed = MeshWallet.brew();
  const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words },
  });
  await wallet.init();
  const address = await wallet.getChangeAddress();
  for (const ada of topups) await topup(provider, address, ada);
  await poll(
    () => provider.fetchAddressUTxOs(address),
    (u) => u.length >= topups.length,
  );
  return { wallet, address, words };
}

/** The devnet faucet refuses overlapping top-ups (other suites share it), so retry with a pause. */
async function topup(provider: YaciProvider, address: string, ada: string) {
  for (let n = 1; ; n++) {
    try {
      return await provider.addressTopup(address, ada);
    } catch (e) {
      if (n >= 8) throw e;
      await new Promise((r) => setTimeout(r, 2_500 * n));
    }
  }
}

const lovelaceAt = async (provider: YaciProvider, address: string) =>
  (await provider.fetchAddressUTxOs(address)).reduce(
    (sum, u) =>
      sum + Number(u.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? 0),
    0,
  );

(canRun ? describe : describe.skip)("Scriven on a Yaci devnet", () => {
  it("pays the DRep once per voted action and refunds funders pro rata", async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);
    const drep = await freshWallet(provider, ["10", "20000", "20000"]);
    const funder1 = await freshWallet(provider, ["10", "500"]);
    const funder2 = await freshWallet(provider, ["10", "500"]);
    const keeper = await freshWallet(provider, ["10", "100"]);
    const treasury = await freshWallet(provider, ["5"]);

    const network = await resolveNetwork(
      {
        network: "preview",
        networkId: 0,
        provider: { kind: "yaci", url: indexerUrl, adminUrl },
        mnemonic: drep.words,
      },
      provider,
    );
    const ctx: ScrivenContext = { provider, network };
    const params = await provider.get("epochs/latest/parameters");
    const deposits = {
      drepDeposit: BigInt(params.drep_deposit),
      govActionDeposit: BigInt(params.gov_action_deposit),
    };
    const builder = () => new TxBuilder({ network, provider, deposits });

    // 1. Register the stake key (proposal return account) and the DRep, whose credential is its payment key.
    const drepKey = deserializeAddress(drep.address).pubKeyHash;
    const rewardAddress = (await drep.wallet.getRewardAddresses())[0]!;
    const stakeKey = deserializeAddress(drep.address).stakeCredentialHash;
    const reg = await builder().build(
      [
        certificate.stakeRegistration({ stake: { type: "KEY", value: stakeKey } }),
        certificate.drepRegistration({ drep: { type: "KEY", value: drepKey } }),
      ],
      { payer: drep.wallet },
    );
    await waitForTx(provider, await signAndSubmit(reg));

    // 2. Two live governance actions to vote on.
    const anchor = {
      url: "https://github.com/AustinChris1/scriven",
      dataHash: "0".repeat(64),
    };
    // One proposal per transaction: Mesh 2.0.1 mis-encodes a list of two.
    const propose = async () => {
      const built = await builder().build(
        [proposal.info({ rewardAccount: rewardAddress, anchor })],
        { payer: drep.wallet },
      );
      const txHash = await signAndSubmit(built);
      await waitForTx(provider, txHash);
      return { txHash, index: 0 } as GovActionId;
    };
    const action0 = await propose();
    const action1 = await propose();
    const action2 = await propose();

    // 3. Launch the vault: funding for ~3 minutes, then a 2-minute pay term.
    const now = await chainTime(provider);
    const termStart = now + 200_000;
    const termEnd = termStart + 150_000;
    const launch1 = await buildLaunchStep1(ctx, drep.wallet, {
      drep: { kind: "key", hash: drepKey },
      payAbstain: false,
      perVote: 10 * ADA,
      retentionMs: MIN_RETENTION_MS,
      maxPaid: 20,
      termStart,
      termEnd,
      minDeposit: 10 * ADA,
      maxFunders: 20,
      maxCloseFee: 3 * ADA,
      minPayout: 2 * ADA,
      periodMs: 3_600_000,
      periodMaxSpend: 25 * ADA,
      maxPayoutFee: 3 * ADA,
      protocolFee: { bps: 200, treasury: treasury.address },
    });
    await waitForTx(provider, await signAndSubmit(launch1.built));
    const d = launch1.deployment;
    // Publish the vault's scripts as reference scripts, a few per transaction.
    for (;;) {
      const next = await buildPublishReferenceScripts(ctx, drep.wallet, d);
      if (!next) break;
      await waitForTx(provider, await signAndSubmit(next.built));
      d.referenceScripts = { ...d.referenceScripts, ...next.refs };
    }
    await waitForTx(
      provider,
      await signAndSubmit(await buildLaunchStep2(ctx, drep.wallet, d, 5 * ADA)),
    );
    const verified = await verifyVault(provider, d);
    expect(verified.checks.filter((c) => !c.ok)).toEqual([]);

    // 4. Two funders deposit before the term starts.
    await waitForTx(provider, await signAndSubmit(await buildDeposit(ctx, funder1.wallet, d, 50 * ADA)));
    await waitForTx(provider, await signAndSubmit(await buildDeposit(ctx, funder2.wallet, d, 30 * ADA)));
    let vault = (await fetchVault(provider, d))!;
    expect(vault.lovelace).toBe(85 * ADA);
    expect(vault.funders.map((f) => f.amount)).toEqual([5 * ADA, 50 * ADA, 30 * ADA]);

    // 5. Pay opens. A claim that keeps the protocol fee is rejected by protocol_fee.
    await waitUntil(provider, termStart + 1_000);
    await expect(
      buildVoteAndClaim(ctx, drep.wallet, d, [{ action: action0, vote: "yes" }], { skipProtocolFee: true }),
    ).rejects.toThrow();

    // The DRep votes on both actions and is paid in the same tx.
    const claim = await buildVoteAndClaim(ctx, drep.wallet, d, [
      { action: action0, vote: "yes" },
      { action: action1, vote: "no" },
    ]);
    expect(claim.payout).toBe(20 * ADA);
    expect(claim.protocolFee).toBe(400_000);
    const treasuryBefore = await lovelaceAt(provider, treasury.address);
    await waitForTx(provider, await signAndSubmit(claim.built));
    vault = (await fetchVault(provider, d))!;
    expect(vault.lovelace).toBe(65 * ADA);
    // 2% of 20 ADA is below the minimum UTxO, so the DRep's wallet tops the treasury output up to 1 ADA.
    expect((await lovelaceAt(provider, treasury.address)) - treasuryBefore).toBe(ADA);
    expect(vault.paid.map((p) => p.action.txHash).sort()).toEqual(
      [action0.txHash, action1.txHash].sort(),
    );

    // 6. Re-voting on a paid action and claiming again: rejected by vote_gate.
    await expect(
      buildVoteAndClaim(ctx, drep.wallet, d, [{ action: action0, vote: "no" }], {
        payFor: [action0],
      }),
    ).rejects.toThrow();

    // 7. Claiming without a vote in the transaction: rejected by vote_gate.
    await expect(
      buildVoteAndClaim(ctx, drep.wallet, d, [], {
        omitVote: true,
        payFor: [{ txHash: "ab".repeat(32), index: 0 }],
      }),
    ).rejects.toThrow();

    // 8. A fresh vote whose full pay would pass the period cap (20 + 10 > 25): rejected by the library's period limit.
    await expect(
      buildVoteAndClaim(ctx, drep.wallet, d, [{ action: action2, vote: "yes" }], { ignoreCap: true }),
    ).rejects.toThrow();
    const capped = await buildVoteAndClaim(ctx, drep.wallet, d, [{ action: action2, vote: "yes" }]);
    expect(capped.payout).toBe(5 * ADA);

    // 9. After the term anyone can close; every funder gets their share.
    const listed = [{ id: "e2e", deployment: d }];
    expect(await closableVaults(provider, listed)).toEqual([]);
    await waitUntil(provider, termEnd + 1_000);
    expect((await closableVaults(provider, listed)).map((l) => l.id)).toEqual(["e2e"]);
    const open = (await fetchVault(provider, d))!;
    const before = await Promise.all(
      [drep, funder1, funder2].map((w) => lovelaceAt(provider, w.address)),
    );
    const close = await buildClose(ctx, keeper.wallet, d);
    const closeTx = await signAndSubmit(close.built);
    await waitForTx(provider, closeTx);
    expect(await fetchVault(provider, d)).toBeNull();
    expect(await closableVaults(provider, listed)).toEqual([]);

    const pot = 65 * ADA - Number(close.built.fee);
    const share = (amount: number) => Math.floor((pot * amount) / (85 * ADA));
    const after = await Promise.all(
      [drep, funder1, funder2].map((w) => lovelaceAt(provider, w.address)),
    );
    const gained = after.map((a, i) => a - before[i]!);
    expect(gained[0]).toBe(share(5 * ADA));
    expect(gained[2]).toBe(share(30 * ADA));
    expect(gained[1]).toBe(pot - share(5 * ADA) - share(30 * ADA));
    // The funder view's estimate, given the real fee, is exactly what each funder got.
    [drep, funder1, funder2].forEach((w, i) =>
      expect(Number(estimatedRefund(d.terms, open.funders, open.lovelace, w.address, Number(close.built.fee)))).toBe(gained[i]),
    );
  }, 900_000);
});
