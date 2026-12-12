import { deserializeAddress, pubKeyAddress, serializeAddressObj } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import {
  estimatedRefund,
  sameOwner,
  type ScrivenTerms,
  compareActions,
  drepId,
  listDeployments,
  nextPeriodState,
  periodEnd,
  protocolFeeOwed,
  claimable,
  DEPLOYMENT_VERSION,
  deriveScripts,
  termsProblems,
  vaultReserve,
  prune,
  refundShares,
} from "./scriven.js";

const tx = (c: string) => c.repeat(64);
const action = (c: string, index = 0) => ({ txHash: tx(c), index });

describe("prune", () => {
  const paid = [
    { action: action("a"), paidAt: 1_000 },
    { action: action("b"), paidAt: 2_000 },
  ];

  it("keeps an entry while paidAt + retention is still ahead of now", () => {
    expect(prune(paid, 1_499, 500)).toEqual(paid);
  });

  it("drops an entry exactly at its retention boundary, like the validator", () => {
    expect(prune(paid, 1_500, 500)).toEqual([paid[1]]);
  });

  it("preserves order", () => {
    expect(prune([...paid].reverse(), 0, 500).map((p) => p.paidAt)).toEqual([2_000, 1_000]);
  });
});

describe("compareActions", () => {
  it("orders by transaction id bytes, then index, as the ledger stores votes", () => {
    const sorted = [action("c", 0), action("a", 2), action("b", 0), action("a", 1)].sort(
      compareActions,
    );
    expect(sorted).toEqual([action("a", 1), action("a", 2), action("b", 0), action("c", 0)]);
  });

  it("ignores hex case", () => {
    expect(compareActions(action("A"), action("a"))).toBe(0);
    expect(compareActions(action("0"), action("F"))).toBeLessThan(0);
  });
});

describe("spending period", () => {
  it("ends at the next multiple of the interval", () => {
    expect(periodEnd(0, 100)).toBe(100);
    expect(periodEnd(99, 100)).toBe(100);
    expect(periodEnd(100, 100)).toBe(200);
  });

  it("accumulates within a period and resets in the next", () => {
    const first = nextPeriodState({ period: 0, accSpend: 0 }, 10, 100, 5);
    expect(first).toEqual({ period: 100, accSpend: 5 });
    expect(nextPeriodState(first, 50, 100, 7)).toEqual({ period: 100, accSpend: 12 });
    expect(nextPeriodState(first, 150, 100, 7)).toEqual({ period: 200, accSpend: 7 });
  });
});

describe("refundShares", () => {
  const sum = (r: { lovelace: bigint }[]) => r.reduce((a, s) => a + s.lovelace, 0n);

  it("splits pro rata and gives rounding to the largest funder", () => {
    const r = refundShares(
      [
        { address: "a", amount: 3 },
        { address: "b", amount: 5 },
        { address: "c", amount: 2 },
      ],
      101,
      1,
    );
    expect(r).toEqual([
      { address: "b", lovelace: 51n },
      { address: "a", lovelace: 30n },
      { address: "c", lovelace: 20n },
    ]);
  });

  it("folds dust shares into the largest funder", () => {
    const r = refundShares(
      [
        { address: "big", amount: 1_000 },
        { address: "tiny", amount: 1 },
      ],
      10_010,
      100,
    );
    expect(r).toEqual([{ address: "big", lovelace: 10_010n }]);
  });

  it("breaks a tie for largest on the first funder, like the validator", () => {
    const r = refundShares(
      [
        { address: "a", amount: 5 },
        { address: "b", amount: 5 },
      ],
      11,
      1,
    );
    expect(r[0]).toEqual({ address: "a", lovelace: 6n });
  });

  it("pays nothing when the pot itself is dust", () => {
    expect(refundShares([{ address: "a", amount: 1 }], 99, 100)).toEqual([]);
  });

  it("always pays out exactly the pot, with every share at least min payout", () => {
    let seed = 7;
    const rand = (n: number) => ((seed = (seed * 48271) % 2147483647) % n) + 1;
    for (let i = 0; i < 200; i++) {
      const funders = Array.from({ length: rand(8) }, (_, j) => ({
        address: `f${j}`,
        amount: rand(50_000_000),
      }));
      const pot = rand(500_000_000);
      const min = rand(2_000_000);
      const r = refundShares(funders, pot, min);
      if (pot < min) {
        expect(r).toEqual([]);
        continue;
      }
      expect(sum(r)).toBe(BigInt(pot));
      expect(new Set(r.map((s) => s.address)).size).toBe(r.length);
      for (const s of r.slice(1)) expect(s.lovelace >= BigInt(min)).toBe(true);
    }
  });
});

describe("funder view", () => {
  const terms = { minPayout: 2_000_000, maxCloseFee: 3_000_000 } as ScrivenTerms;
  const funders = [
    { address: "drep", amount: 10_000_000 },
    { address: "f1", amount: 10_000_000 },
    { address: "f2", amount: 6_000_000 },
  ];

  it("estimates each refund from the vault minus the default close fee", () => {
    expect(estimatedRefund(terms, funders, 21_000_000, "f1")).toBe(7_692_307n);
    expect(estimatedRefund(terms, funders, 21_000_000, "f2")).toBe(4_615_384n);
    expect(estimatedRefund(terms, funders, 21_000_000, "drep")).toBe(7_692_309n);
  });

  it("uses the real fee when given one, and owes a stranger nothing", () => {
    expect(estimatedRefund(terms, funders, 21_000_000, "f2", 1_200_000)).toBe(4_569_230n);
    expect(estimatedRefund(terms, funders, 21_000_000, "nobody")).toBe(0n);
  });

  it("matches a funder by address or by stake key, never by payment key alone", () => {
    const me = "addr_test1qpy33m6pct28wxt8kax56lghzpkrcurawxktlg8l62m0e33l3w7qe4ecjkn2ud52wyway8mrznd5gcn5gqxen9ptxnsqk7el9a";
    const { pubKeyHash, stakeCredentialHash } = deserializeAddress(me);
    const otherPayment = serializeAddressObj(pubKeyAddress("ab".repeat(28), stakeCredentialHash), 0);
    const otherStake = serializeAddressObj(pubKeyAddress(pubKeyHash, "cd".repeat(28)), 0);
    const enterprise = serializeAddressObj(pubKeyAddress(pubKeyHash), 0);
    expect(sameOwner(me, me)).toBe(true);
    expect(sameOwner(otherPayment, me)).toBe(true);
    expect(sameOwner(otherStake, me)).toBe(false);
    expect(sameOwner(enterprise, me)).toBe(false);
  });
});

describe("protocolFeeOwed", () => {
  const terms = (bps?: number) =>
    ({ protocolFee: bps === undefined ? undefined : { bps, treasury: "addr_test1" } }) as never;

  it("takes basis points of the payout, rounded down like protocol_fee", () => {
    expect(protocolFeeOwed(terms(200), 5_000_000)).toBe(100_000);
    expect(protocolFeeOwed(terms(200), 10_000_049)).toBe(200_000);
  });

  it("is zero without a fee or without a payout", () => {
    expect(protocolFeeOwed(terms(), 5_000_000)).toBe(0);
    expect(protocolFeeOwed(terms(200), 0)).toBe(0);
  });
});

describe("drepId", () => {
  it("encodes a key hash as a CIP-129 DRep id", () => {
    expect(drepId("12dcc3abb947852608a14418602109503a4e64dd2f0bc5e8f018b843")).toBe(
      "drep1ygfdesath9rc2fsg59zpscppp9gr5nnym5hsh30g7qvtssc24kd5y",
    );
  });
});

describe("listDeployments", () => {
  it("skips label rows that are not valid Scriven records", async () => {
    const fetcher = {
      get: async () => [
        { tx_hash: tx("1"), json_metadata: { v: 1, d: ["{not json"] } },
        { tx_hash: tx("2"), json_metadata: { v: 1, d: [JSON.stringify({ version: 2 })] } },
        { tx_hash: tx("3"), json_metadata: "spam" },
      ],
    };
    expect(await listDeployments(fetcher as never)).toEqual([]);
  });
});

describe("claim limits", () => {
  const t = { perVote: 5_000_000 } as never;
  it("reserves the vault's min UTxO, growing with new paid entries", () => {
    const empty = "00".repeat(442);
    expect(vaultReserve(empty, 0)).toBeGreaterThan((160 + 442) * 4_310);
    expect(vaultReserve(empty, 9)).toBeGreaterThan(vaultReserve(empty, 0));
    // 788 bytes after 7 entries fitted in 5 ADA on preprod; the reserve covers that state.
    expect(vaultReserve("00".repeat(788), 0)).toBeGreaterThanOrEqual(4_700_000);
  });
  it("never pays more than the vault can spare", () => {
    expect(claimable(t, 9, 50_000_000, 27_000_000, 5_600_000)).toBe(21_400_000);
    expect(claimable(t, 2, 50_000_000, 27_000_000, 5_600_000)).toBe(10_000_000);
    expect(claimable(t, 9, 15_000_000, 27_000_000, 5_600_000)).toBe(15_000_000);
    expect(claimable(t, 1, 50_000_000, 5_000_000, 5_600_000)).toBe(0);
  });
});

describe("record versions", () => {
  // Vault 1 on preprod (launch ab37c0fb…), published before the hardened validators.
  const v1 = {"version": 1, "networkId": 0, "walletSeed": {"txHash": "724f5ff41ec5df6976c57f12cc94aefc23cf97ebe88619d90bf27838aa3c1ed6", "outputIndex": 0}, "walletTokenName": "7363726976656e", "settingsSeed": {"txHash": "724f5ff41ec5df6976c57f12cc94aefc23cf97ebe88619d90bf27838aa3c1ed6", "outputIndex": 1}, "terms": {"drep": {"kind": "key", "hash": "12dcc3abb947852608a14418602109503a4e64dd2f0bc5e8f018b843"}, "payAbstain": false, "perVote": 5000000, "retentionMs": 6048000000, "maxPaid": 60, "termStart": 1796919780000, "termEnd": 1797622200000, "minDeposit": 10000000, "maxFunders": 40, "maxCloseFee": 3000000, "minPayout": 2000000, "periodMs": 2592000000, "periodMaxSpend": 50000000, "maxPayoutFee": 3000000, "drepPaymentKeyHash": "4918ef41c2d4771967b74d4d7d17106c3c707d71acbfa0ffd2b6fcc6"}} as never;
  it("derives a version-1 vault's original preprod scripts", () => {
    const s = deriveScripts(v1);
    expect(s.voteGateHash).toBe("dfb5aa256b841d6a7d41235cbd090c40979d2c1750017e10a566114e");
    expect(s.adminHash).toBe("23c4974a69a3ce26ec4ec0abc58a0c299943b4bed6b4ae4eeeec0064");
    expect(s.walletHash).toBe("f65b4f99815e1e5421a857a319eb868a2fe863c0b6a1a5193bd1eff1");
  });
  it("derives different, hardened scripts for the same terms as version 2", () => {
    const s = deriveScripts({ ...(v1 as object), version: DEPLOYMENT_VERSION } as never);
    expect(s.voteGateHash).not.toBe("dfb5aa256b841d6a7d41235cbd090c40979d2c1750017e10a566114e");
    expect(DEPLOYMENT_VERSION).toBe(2);
  });
  it("flags unsafe terms", () => {
    expect(termsProblems({ retentionMs: 6_048_000_000, minPayout: 2_000_000, maxCloseFee: 3_000_000 })).toEqual([]);
    expect(termsProblems({ retentionMs: 1, minPayout: 9_000_000, maxCloseFee: 9_000_000 })).toHaveLength(3);
  });
});
