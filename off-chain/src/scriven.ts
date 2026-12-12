// Scriven off-chain core, free of Node-only deps so the web app imports it directly.

import {
  applyParamsToScript,
  type BuiltTx,
  type Data,
  deserializeAddress,
  deserializeDatum,
  guard,
  type IFetcher,
  mConStr0,
  mConStr1,
  metadata,
  mint,
  type NetworkInput,
  networkConfig,
  output,
  type PartEntry,
  type PlutusScript,
  resolveScriptHash,
  serializeRewardAddress,
  spend,
  stringToHex,
  toMeshUtxo,
  toUtxo,
  TxBuilder,
  type TxWallet,
  type UTxO,
  validity,
  vote,
  withdrawal,
} from "@meshsdk/core";
import {
  addressToData,
  authorizationParts,
  type Credential,
  credentialToData,
  feeCapScript,
  invokeWithdrawalScript,
  launchParts,
  lovelaceSpendingPeriodLimitScript,
  registerWithdrawalScript,
  SETTINGS_TOKEN_NAME,
  settingsScript,
  settingsScriptAddress,
  smartWalletScript,
  smartWalletScriptAddress,
  spendingPeriodStateToData,
  walletCloseParts,
  walletConfigToData,
  walletDatumToData,
  walletDepositParts,
  walletMintRedeemer,
  walletSpendParts,
} from "@contracts-library/meshjs";

import { bundledBlueprint, legacyBlueprints } from "./blueprint.generated.js";
import { findValidator } from "./blueprint.js";

// ------------------------------------------------------------------ types

/** A UTxO reference as stored in a deployment record. */
export type OutRef = { txHash: string; outputIndex: number };

/** A governance action id. */
export type GovActionId = { txHash: string; index: number };

/** The terms a vault is launched with. All times are POSIX ms. */
export type ScrivenTerms = {
  /** The DRep's voting credential (a key or script hash). */
  drep: Credential;
  /** The DRep's payment key hash: the Settings member who must sign payouts. */
  drepPaymentKeyHash: string;
  /** Whether Abstain earns pay. */
  payAbstain: boolean;
  /** Lovelace paid per newly paid governance action. */
  perVote: number;
  /** How long a paid action is remembered; 2 × (govActionLifetime + 1) epochs. */
  retentionMs: number;
  /** Largest number of remembered actions. */
  maxPaid: number;
  /** Deposits close and pay opens. */
  termStart: number;
  /** Pay closes and the vault can be closed. */
  termEnd: number;
  /** Smallest accepted deposit, lovelace. */
  minDeposit: number;
  /** Largest number of funders. */
  maxFunders: number;
  /** Largest fee a Close may take from the vault, lovelace. */
  maxCloseFee: number;
  /** Refund shares below this go to the largest funder, lovelace. */
  minPayout: number;
  /** Library period limit: interval (ms) and lovelace cap per interval. */
  periodMs: number;
  periodMaxSpend: number;
  /** Library fee cap on every payout transaction, lovelace. */
  maxPayoutFee: number;
  /** Optional protocol fee: basis points of each payout sent to the treasury address. */
  protocolFee?: { bps: number; treasury: string };
};

/** Public data that re-derives every script of a vault, so funders can verify it. */
export type ScrivenDeployment = {
  /** 2 since the hardened vote_gate and admin; 1 records keep their original scripts. */
  version: 1 | 2;
  networkId: 0 | 1;
  /** One-shot seed of the wallet NFT (and the admin). */
  walletSeed: OutRef;
  /** Hex asset name of the wallet NFT. */
  walletTokenName: string;
  /** One-shot seed of the Settings instance holding `WalletConfig`. */
  settingsSeed: OutRef;
  terms: ScrivenTerms;
  /** Where each script is published as a reference script, by script hash. */
  referenceScripts?: Record<string, OutRef>;
};

/** Every script and identifier of a vault, derived from its deployment. */
export type ScrivenScripts = {
  settings: PlutusScript;
  settingsPolicy: string;
  settingsAddress: string;
  admin: PlutusScript;
  adminHash: string;
  wallet: PlutusScript;
  walletHash: string;
  walletAddress: string;
  walletUnit: string;
  voteGate: PlutusScript;
  voteGateHash: string;
  funderLedger: PlutusScript;
  funderLedgerHash: string;
  periodLimit: PlutusScript;
  periodLimitHash: string;
  feeCap: PlutusScript;
  feeCapHash: string;
  protocolFee?: PlutusScript;
  protocolFeeHash?: string;
};

export type PaidAction = { action: GovActionId; paidAt: number };
export type Funder = { address: string; amount: number };
export type PeriodState = { period: number; accSpend: number };

/** The decoded state of a live vault. */
export type VaultState = {
  utxo: UTxO;
  lovelace: number;
  paid: PaidAction[];
  period: PeriodState;
  funders: Funder[];
  /** The raw spender/depositor maps, for verification. */
  spenders: { scriptHash: string; data: unknown }[];
  depositors: { scriptHash: string; data: unknown }[];
};

export type ScrivenContext = {
  provider: IFetcher & { submitTx?: (tx: string) => Promise<string> };
  network: NetworkInput;
};

export const WALLET_TOKEN_NAME = stringToHex("scriven");

// ------------------------------------------------------- compiled scripts

/** On-chain floors and ceilings since record version 2; Verify applies them to every vault. */
export const MIN_RETENTION_MS = 6_048_000_000;
export const MIN_PAYOUT_CEILING = 2_000_000;
export const CLOSE_FEE_CEILING = 3_000_000;

/** Terms a funder can rely on: long memory of paid actions, real refunds, a small close fee. */
export function termsProblems(t: Pick<ScrivenTerms, "retentionMs" | "minPayout" | "maxCloseFee">): string[] {
  return [
    t.retentionMs < MIN_RETENTION_MS && "remembers paid actions for less than 70 days",
    t.minPayout > MIN_PAYOUT_CEILING && "minimum refund above 2 ADA",
    t.maxCloseFee > CLOSE_FEE_CEILING && "close fee cap above 3 ADA",
  ].filter((x): x is string => !!x);
}

/** Record version written by new launches. */
export const DEPLOYMENT_VERSION = 2;

function compiled(suffix: string, version: number = DEPLOYMENT_VERSION): string {
  if (bundledBlueprint === null) {
    throw new Error("No blueprint bundled: run the on-chain build first.");
  }
  const legacy = version === DEPLOYMENT_VERSION ? undefined : legacyBlueprints[version];
  if (legacy && legacy.validators.some((v) => v.title.endsWith(`.${suffix}`))) return findValidator(legacy, suffix);
  return findValidator(bundledBlueprint, suffix);
}

function apply(code: string, params: Data[]): PlutusScript {
  return { code: applyParamsToScript(code, params, "Mesh"), version: "V3" };
}

const hashOf = (s: PlutusScript) => resolveScriptHash(s.code, s.version);

// ------------------------------------------------------------ data encoders

const bool = (b: boolean): Data => (b ? mConStr1([]) : mConStr0([]));

export function outRefToData(r: OutRef): Data {
  return mConStr0([r.txHash, r.outputIndex]);
}

export function govActionIdToData(a: GovActionId): Data {
  return mConStr0([a.txHash, a.index]);
}

export function voteGateConfigToData(t: ScrivenTerms): Data {
  return mConStr0([
    credentialToData(t.drep),
    bool(t.payAbstain),
    t.perVote,
    t.retentionMs,
    t.maxPaid,
    t.termStart,
    t.termEnd,
  ]);
}

export function funderLedgerConfigToData(t: ScrivenTerms): Data {
  return mConStr0([t.termStart, t.minDeposit, t.maxFunders]);
}

export function adminConfigToData(t: ScrivenTerms): Data {
  return mConStr0([t.termEnd, t.maxCloseFee, t.minPayout]);
}

export function voteGateStateToData(paid: PaidAction[]): Data {
  return mConStr0([
    paid.map((p) => mConStr0([govActionIdToData(p.action), p.paidAt])),
  ]);
}

export function funderLedgerToData(funders: Funder[]): Data {
  return mConStr0([
    funders.map((f) => mConStr0([addressToData(f.address), f.amount])),
  ]);
}

/** Canonical marker of a stateless delegated script (`fee_cap`). */
const STATELESS: Data = 0;

// ------------------------------------------------------- script derivation

export function deriveScripts(d: ScrivenDeployment): ScrivenScripts {
  const t = d.terms;
  const settings = settingsScript({
    seedUtxo: d.settingsSeed,
    proposeAuth: { kind: "key", hash: t.drepPaymentKeyHash },
    applyAuth: { kind: "key", hash: t.drepPaymentKeyHash },
    applyDelay: 0,
    settingsTokenName: SETTINGS_TOKEN_NAME,
  });
  const settingsPolicy = hashOf(settings);

  const admin = apply(compiled("scriven_admin.withdraw", d.version), [
    outRefToData(d.walletSeed),
    d.walletTokenName,
    adminConfigToData(t),
  ]);
  const adminHash = hashOf(admin);

  const wallet = smartWalletScript({
    seedUtxo: d.walletSeed,
    settingsPolicy,
    settingsTokenName: SETTINGS_TOKEN_NAME,
    walletTokenName: d.walletTokenName,
    admin: { kind: "script", hash: adminHash },
  });
  const walletHash = hashOf(wallet);
  const walletCredential: Credential = { kind: "script", hash: walletHash };
  const pinned = { wallet: walletCredential, walletTokenName: d.walletTokenName };

  const voteGate = apply(compiled("vote_gate.withdraw", d.version), [
    credentialToData(walletCredential),
    d.walletTokenName,
    voteGateConfigToData(t),
  ]);
  const funderLedger = apply(compiled("funder_ledger.withdraw", d.version), [
    credentialToData(walletCredential),
    d.walletTokenName,
    funderLedgerConfigToData(t),
  ]);
  const periodLimit = lovelaceSpendingPeriodLimitScript({
    ...pinned,
    interval: t.periodMs,
    maxSpend: t.periodMaxSpend,
  });
  const feeCap = feeCapScript({ ...pinned, maxFee: t.maxPayoutFee });
  const protocolFee = t.protocolFee
    ? apply(compiled("protocol_fee.withdraw", d.version), [
        credentialToData(walletCredential),
        d.walletTokenName,
        mConStr0([t.protocolFee.bps, addressToData(t.protocolFee.treasury)]),
      ])
    : undefined;

  return {
    settings,
    settingsPolicy,
    settingsAddress: settingsScriptAddress(settings, d.networkId),
    admin,
    adminHash,
    wallet,
    walletHash,
    walletAddress: smartWalletScriptAddress(wallet, d.networkId),
    walletUnit: walletHash + d.walletTokenName,
    voteGate,
    voteGateHash: hashOf(voteGate),
    funderLedger,
    funderLedgerHash: hashOf(funderLedger),
    periodLimit,
    periodLimitHash: hashOf(periodLimit),
    feeCap,
    feeCapHash: hashOf(feeCap),
    ...(protocolFee && { protocolFee, protocolFeeHash: hashOf(protocolFee) }),
  };
}

/** The delegated spender scripts every payout runs. */
function spenderScripts(s: ScrivenScripts): PlutusScript[] {
  return [s.voteGate, s.periodLimit, s.feeCap, ...(s.protocolFee ? [s.protocolFee] : [])];
}

/** Fee owed to the treasury on a payout, as `protocol_fee` checks it. */
export function protocolFeeOwed(t: ScrivenTerms, payout: number): number {
  return t.protocolFee && payout > 0 ? Math.floor((payout * t.protocolFee.bps) / 10_000) : 0;
}

/** The wallet datum for the given state, keyed by the derived script hashes. */
function walletDatum(
  s: ScrivenScripts,
  paid: PaidAction[],
  period: PeriodState,
  funders: Funder[],
) {
  return {
    spenders: [
      { scriptHash: s.voteGateHash, data: voteGateStateToData(paid) },
      { scriptHash: s.periodLimitHash, data: spendingPeriodStateToData(period) },
      { scriptHash: s.feeCapHash, data: STATELESS },
      ...(s.protocolFeeHash ? [{ scriptHash: s.protocolFeeHash, data: STATELESS }] : []),
    ],
    depositors: [
      { scriptHash: s.funderLedgerHash, data: funderLedgerToData(funders) },
    ],
  };
}

// Pure rules: the validators' arithmetic, so builders produce the exact transitions the chain checks.

export function prune(paid: PaidAction[], now: number, retentionMs: number) {
  return paid.filter((p) => p.paidAt + retentionMs > now);
}

const sameAction = (a: GovActionId, b: GovActionId) =>
  a.txHash === b.txHash && a.index === b.index;

/** Ledger order of governance action ids: transaction id bytes, then index. */
export function compareActions(a: GovActionId, b: GovActionId): number {
  const x = a.txHash.toLowerCase();
  const y = b.txHash.toLowerCase();
  return x < y ? -1 : x > y ? 1 : a.index - b.index;
}

export function periodEnd(time: number, interval: number): number {
  return (Math.floor(time / interval) + 1) * interval;
}

export function nextPeriodState(
  current: PeriodState,
  lower: number,
  interval: number,
  spent: number,
): PeriodState {
  const period = periodEnd(lower, interval);
  return current.period === period
    ? { period, accSpend: current.accSpend + spent }
    : { period, accSpend: spent };
}

/** Refunds as `scriven_admin` checks them: shares at or above `minPayout`, the largest funder takes the rest. */
export function refundShares(
  funders: Funder[],
  pot: number,
  minPayout: number,
): { address: string; lovelace: bigint }[] {
  if (pot < minPayout || funders.length === 0) return [];
  const total = funders.reduce((a, f) => a + BigInt(f.amount), 0n);
  let top = funders[0]!;
  for (const f of funders) if (f.amount > top.amount) top = f;
  const shares = funders
    .filter((f) => f.address !== top.address)
    .map((f) => ({
      address: f.address,
      lovelace: (BigInt(pot) * BigInt(f.amount)) / total,
    }))
    .filter((s) => s.lovelace >= BigInt(minPayout));
  const owed = shares.reduce((a, s) => a + s.lovelace, 0n);
  return [{ address: top.address, lovelace: BigInt(pot) - owed }, ...shares];
}

// --------------------------------------------------------------- decoding

type Json = {
  constructor?: number | bigint;
  fields?: Json[];
  int?: number | bigint;
  bytes?: string;
  list?: Json[];
  map?: { k: Json; v: Json }[];
};

const int = (j: Json | undefined) => Number(j?.int ?? NaN);

function credentialFromJson(j: Json): { kind: "key" | "script"; hash: string } {
  return {
    kind: Number(j.constructor) === 0 ? "key" : "script",
    hash: j.fields?.[0]?.bytes ?? "",
  };
}

function addressFromJson(j: Json, networkId: 0 | 1): string {
  const payment = credentialFromJson(j.fields![0]!);
  const stakeOpt = j.fields![1]!;
  let stake: { kind: "key" | "script"; hash: string } | undefined;
  if (Number(stakeOpt.constructor) === 0) {
    // Some(Inline(credential))
    stake = credentialFromJson(stakeOpt.fields![0]!.fields![0]!);
  }
  return buildAddress(payment, stake, networkId);
}

/** Bech32 address from credentials (base or enterprise). */
function buildAddress(
  payment: { kind: "key" | "script"; hash: string },
  stake: { kind: "key" | "script"; hash: string } | undefined,
  networkId: 0 | 1,
): string {
  // Header nibble per CIP-19.
  const type = stake
    ? (payment.kind === "script" ? 1 : 0) | (stake.kind === "script" ? 2 : 0)
    : payment.kind === "script"
      ? 7
      : 6;
  const header = ((type << 4) | networkId).toString(16).padStart(2, "0");
  const hex = header + payment.hash + (stake?.hash ?? "");
  return bech32Address(hex, networkId === 1 ? "addr" : "addr_test");
}

// Minimal bech32 (BIP-173) encoder, to avoid a browser-hostile dependency.
const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
function polymod(values: number[]): number {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const b = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((b >>> i) & 1) chk ^= G[i]!;
  }
  return chk >>> 0;
}
function bech32Address(hex: string, hrp: string): string {
  const bytes = hex.match(/../g)!.map((h) => parseInt(h, 16));
  const words: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const b of bytes) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      words.push((acc >>> bits) & 31);
    }
  }
  if (bits > 0) words.push((acc << (5 - bits)) & 31);
  const expand = [
    ...[...hrp].map((c) => c.charCodeAt(0) >> 5),
    0,
    ...[...hrp].map((c) => c.charCodeAt(0) & 31),
  ];
  const mod = polymod([...expand, ...words, 0, 0, 0, 0, 0, 0]) ^ 1;
  const checksum = [0, 1, 2, 3, 4, 5].map((i) => (mod >>> (5 * (5 - i))) & 31);
  return `${hrp}1${[...words, ...checksum].map((w) => CHARSET[w]).join("")}`;
}

/** CIP-129 DRep id: header 0x22 for a key hash, 0x23 for a script hash. */
export function drepId(hash: string, script = false): string {
  return bech32Address((script ? "23" : "22") + hash, "drep");
}

/** Decode a vault UTxO's datum into its Scriven state. */
export function decodeVault(
  utxo: UTxO,
  s: ScrivenScripts,
  networkId: 0 | 1,
): VaultState {
  const datum = deserializeDatum<Json>(utxo.output.plutusData!);
  const spenders = (datum.fields![0]!.map ?? []).map((e) => ({
    scriptHash: e.k.bytes!,
    data: e.v,
  }));
  const depositors = (datum.fields![1]!.map ?? []).map((e) => ({
    scriptHash: e.k.bytes!,
    data: e.v,
  }));
  const find = (list: typeof spenders, hash: string) => {
    const entry = list.find((e) => e.scriptHash === hash);
    if (!entry) throw new Error(`Vault datum does not list script ${hash}`);
    return entry.data as Json;
  };
  const gate = find(spenders, s.voteGateHash);
  const paid = (gate.fields![0]!.list ?? []).map((p) => ({
    action: {
      txHash: p.fields![0]!.fields![0]!.bytes!,
      index: int(p.fields![0]!.fields![1]),
    },
    paidAt: int(p.fields![1]),
  }));
  const periodJson = find(spenders, s.periodLimitHash);
  const ledger = find(depositors, s.funderLedgerHash);
  const funders = (ledger.fields![0]!.list ?? []).map((f) => ({
    address: addressFromJson(f.fields![0]!, networkId),
    amount: int(f.fields![1]),
  }));
  const lovelace = Number(
    utxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? 0,
  );
  return {
    utxo,
    lovelace,
    paid,
    period: {
      period: int(periodJson.fields![0]),
      accSpend: int(periodJson.fields![1]),
    },
    funders,
    spenders,
    depositors,
  };
}

// ------------------------------------------------------------------ chain

/** The chain's "now": the latest block's time (POSIX ms). */
export async function chainTime(fetcher: IFetcher): Promise<number> {
  const block = await fetcher.get("blocks/latest");
  return Number(block.time) * 1000;
}

async function findUnit(
  fetcher: IFetcher,
  address: string,
  unit: string,
): Promise<UTxO | undefined> {
  const utxos = await fetcher.fetchAddressUTxOs(address);
  const utxo = utxos.find((u) =>
    u.output.amount.some((a) => a.unit === unit && a.quantity === "1"),
  );
  // Indexers may re-encode an inline datum, so drop their hash and keep the datum itself.
  return utxo && utxo.output.plutusData
    ? { ...utxo, output: { ...utxo.output, dataHash: undefined } }
    : utxo;
}

/** The live vault UTxO and its decoded state, or null once closed. */
export async function fetchVault(
  fetcher: IFetcher,
  d: ScrivenDeployment,
): Promise<VaultState | null> {
  const s = deriveScripts(d);
  const utxo = await findUnit(fetcher, s.walletAddress, s.walletUnit);
  return utxo ? decodeVault(utxo, s, d.networkId) : null;
}

async function fetchSettingsUtxo(fetcher: IFetcher, s: ScrivenScripts) {
  const utxo = await findUnit(
    fetcher,
    s.settingsAddress,
    s.settingsPolicy + SETTINGS_TOKEN_NAME,
  );
  if (!utxo) throw new Error("Settings UTxO not found");
  return utxo;
}

/** What a funder runs before depositing: datum hashes, admin and Settings member match the record. */
export async function verifyVault(
  fetcher: IFetcher,
  d: ScrivenDeployment,
): Promise<{ ok: boolean; checks: { label: string; ok: boolean }[] }> {
  const s = deriveScripts(d);
  const vault = await fetchVault(fetcher, d);
  const checks: { label: string; ok: boolean }[] = [];
  if (vault) {
    checks.push({ label: "Vault UTxO with its NFT exists", ok: true });
  } else {
    // No vault UTxO is only healthy if Close burned the NFT, so it can never pay again.
    let burned = false;
    try {
      const a = (await fetcher.get(`assets/${s.walletHash}${d.walletTokenName}`)) as { quantity?: string };
      burned = a.quantity === "0";
    } catch {
      burned = false;
    }
    checks.push({ label: burned ? "Vault closed: its NFT is burned, so it can never pay again" : "Vault UTxO with its NFT exists", ok: burned });
  }
  if (vault) {
    const spenderHashes = vault.spenders.map((e) => e.scriptHash).sort();
    const expected = spenderScripts(s).map(hashOf).sort();
    checks.push({
      label: s.protocolFee
        ? `Spenders are exactly vote_gate, period limit, fee cap and a ${d.terms.protocolFee!.bps / 100}% protocol fee`
        : "Spenders are exactly vote_gate, period limit and fee cap",
      ok: JSON.stringify(spenderHashes) === JSON.stringify(expected),
    });
    checks.push({
      label: "Depositor is exactly funder_ledger",
      ok:
        vault.depositors.length === 1 &&
        vault.depositors[0]!.scriptHash === s.funderLedgerHash,
    });
    checks.push({
      label: "Vault sits at the wallet address derived with scriven_admin as admin",
      ok: vault.utxo.output.address === s.walletAddress,
    });
  }
  try {
    const settings = await fetchSettingsUtxo(fetcher, s);
    const cfg = deserializeDatum<Json>(settings.output.plutusData!).fields![0]!;
    const members = (cfg.fields![0]!.list ?? []).map((m) => m.bytes);
    checks.push({
      label: "Settings member is the DRep's payment key (threshold 1)",
      ok:
        members.length === 1 &&
        members[0] === d.terms.drepPaymentKeyHash &&
        int(cfg.fields![1]) === 1,
    });
  } catch {
    checks.push({ label: "Settings UTxO exists", ok: false });
  }
  const unsafe = termsProblems(d.terms);
  checks.push({
    label: unsafe.length
      ? `Terms are unsafe: ${unsafe.join(", ")}`
      : "Terms within Scriven's limits: 70-day memory of paid actions, refunds from 2 ADA, close fee at most 3 ADA",
    ok: unsafe.length === 0,
  });
  return { ok: checks.every((c) => c.ok), checks };
}

// ------------------------------------------------------- reference scripts

/** An address no one can spend from: no script has an all-zero hash. */
export function unspendableAddress(networkId: 0 | 1): string {
  return buildAddress({ kind: "script", hash: "00".repeat(28) }, undefined, networkId);
}

/** The scripts a vault's transactions witness, largest first. */
function referencedScripts(s: ScrivenScripts): PlutusScript[] {
  return [s.wallet, s.admin, s.funderLedger, ...spenderScripts(s)].sort(
    (a, b) => b.code.length - a.code.length,
  );
}

/** Next tx publishing unpublished scripts as references, or null when all are; merge refs on confirm. */
export async function buildPublishReferenceScripts(
  ctx: ScrivenContext,
  wallet: TxWallet,
  d: ScrivenDeployment,
): Promise<{ built: BuiltTx; refs: Record<string, OutRef> } | null> {
  const s = deriveScripts(d);
  const done = d.referenceScripts ?? {};
  const pending = referencedScripts(s).filter((p) => !done[hashOf(p)]);
  if (pending.length === 0) return null;
  const batch: PlutusScript[] = [];
  let bytes = 0;
  for (const p of pending) {
    const size = p.code.length / 2;
    if (batch.length > 0 && bytes + size > 12_000) break;
    batch.push(p);
    bytes += size;
  }
  const builder = new TxBuilder({ network: ctx.network, provider: ctx.provider });
  const address = unspendableAddress(d.networkId);
  const built = await builder.build(
    batch.map((p) => output({ address, value: {}, scriptRef: p })),
    { payer: wallet, canSelect: (u) => !sameRef(u, d.walletSeed) },
  );
  const refs: Record<string, OutRef> = {};
  batch.forEach((p, i) => {
    refs[hashOf(p)] = { txHash: built.txHash, outputIndex: i };
  });
  return { built, refs };
}

const refSourceCache = new Map<string, unknown>();

/** Mesh's own reference-script source for a published script. */
async function referenceSource(
  fetcher: IFetcher,
  hash: string,
  ref: OutRef,
): Promise<unknown> {
  const key = `${hash}@${ref.txHash}#${ref.outputIndex}`;
  const cached = refSourceCache.get(key);
  if (cached) return cached;
  const [utxo] = await fetcher.fetchUTxOs(ref.txHash, ref.outputIndex);
  if (!utxo) throw new Error(`Reference script ${hash} not found at ${ref.txHash}#${ref.outputIndex}`);
  const part = withdrawal.plutus({
    script: { reference: toUtxo(utxo) },
    redeemer: { data: mConStr0([]) },
    amount: 0n,
  });
  const source = (part as unknown as { witness: { script: unknown } }).witness.script;
  refSourceCache.set(key, source);
  return source;
}

function swapScripts(node: unknown, sources: Map<string, unknown>): unknown {
  if (Array.isArray(node)) return node.map((n) => swapScripts(n, sources));
  if (node === null || typeof node !== "object") return node;
  const o = node as Record<string | symbol, unknown>;
  if (o.type === "attached" && typeof o.scriptHash === "string" && sources.has(o.scriptHash)) {
    return sources.get(o.scriptHash);
  }
  const proto = Object.getPrototypeOf(o);
  if (proto !== Object.prototype && proto !== null) return node;
  const copy: Record<string | symbol, unknown> = {};
  for (const k of Reflect.ownKeys(o)) copy[k] = swapScripts(o[k], sources);
  return copy;
}

/** Swap attached scripts for their published references, leaving the library's parts unchanged. */
async function useReferenceScripts(
  parts: PartEntry[],
  fetcher: IFetcher,
  d: ScrivenDeployment,
): Promise<PartEntry[]> {
  const sources = new Map<string, unknown>();
  for (const [hash, ref] of Object.entries(d.referenceScripts ?? {})) {
    sources.set(hash, await referenceSource(fetcher, hash, ref));
  }
  return swapScripts(parts, sources) as PartEntry[];
}

// ------------------------------------------------------------ transactions

function keyHashOf(address: string): string {
  const { pubKeyHash } = deserializeAddress(address);
  if (!pubKeyHash) throw new Error(`${address} has no payment key`);
  return pubKeyHash;
}

function sameRef(u: { txHash: string; outputIndex: number }, r: OutRef) {
  return u.txHash === r.txHash && u.outputIndex === r.outputIndex;
}

/** Align a time to the start of its slot, as the chain will see it. */
function slotTime(builder: TxBuilder, time: number): number {
  return Number(builder.timeAt(builder.slotAt(time)));
}

/** Launch needs two seed UTxOs: a self-send that splits a single-UTxO wallet, or null if not needed. */
export async function buildSeedSplit(ctx: ScrivenContext, wallet: TxWallet): Promise<BuiltTx | null> {
  const builder = new TxBuilder({ network: ctx.network, provider: ctx.provider });
  const { utxos, changeAddress } = await builder.readPayer(wallet);
  if (utxos.length >= 2) return null;
  return builder.build([output({ address: changeAddress, value: { lovelace: 10_000_000n } })], {
    payer: wallet,
  });
}

/** Launch 1/2: Settings with the DRep as sole member, and register the admin before the mint needs it. */
export async function buildLaunchStep1(
  ctx: ScrivenContext,
  wallet: TxWallet,
  terms: Omit<ScrivenTerms, "drepPaymentKeyHash">,
): Promise<{ built: BuiltTx; deployment: ScrivenDeployment }> {
  const unsafe = termsProblems(terms);
  if (unsafe.length) throw new Error(`Unsafe terms: ${unsafe.join(", ")}.`);
  const builder = new TxBuilder({ network: ctx.network, provider: ctx.provider });
  const { utxos, changeAddress } = await builder.readPayer(wallet);
  if (utxos.length < 2) {
    throw new Error("Launching needs two UTxOs in the wallet (send some ADA to yourself first).");
  }
  const sorted = [...utxos].sort(
    (a, b) => Number(b.value.lovelace ?? 0n) - Number(a.value.lovelace ?? 0n),
  );
  const settingsSeed = sorted[0]!;
  const walletSeed = sorted[1]!;
  const networkId = networkConfig(ctx.network).networkId === 1 ? 1 : 0;
  const deployment: ScrivenDeployment = {
    version: DEPLOYMENT_VERSION,
    networkId,
    walletSeed: { txHash: walletSeed.txHash, outputIndex: walletSeed.outputIndex },
    walletTokenName: WALLET_TOKEN_NAME,
    settingsSeed: {
      txHash: settingsSeed.txHash,
      outputIndex: settingsSeed.outputIndex,
    },
    terms: { ...terms, drepPaymentKeyHash: keyHashOf(changeAddress) },
  };
  const s = deriveScripts(deployment);
  const parts: PartEntry[] = [
    launchParts({
      script: s.settings,
      seedUtxo: toMeshUtxo(settingsSeed),
      datum: {
        current: walletConfigToData({
          members: [deployment.terms.drepPaymentKeyHash],
          threshold: 1,
        }),
        next: null,
        nextApply: null,
      },
      applyAuth: { kind: "key", hash: deployment.terms.drepPaymentKeyHash },
      networkId,
    }),
    registerWithdrawalScript(s.admin),
  ];
  const built = await builder.build(parts, {
    payer: wallet,
    // The wallet seed must survive until step 2 spends it.
    canSelect: (u) => !sameRef(u, deployment.walletSeed),
  });
  return { built, deployment };
}

/** Launch 2/2: mint the wallet NFT wired to its delegated scripts, crediting the DRep's initial value. */
export async function buildLaunchStep2(
  ctx: ScrivenContext,
  wallet: TxWallet,
  d: ScrivenDeployment,
  initialLovelace: number,
): Promise<BuiltTx> {
  const builder = new TxBuilder({ network: ctx.network, provider: ctx.provider });
  const { utxos, changeAddress } = await builder.readPayer(wallet);
  const seed = utxos.find((u) => sameRef(u, d.walletSeed));
  if (!seed) throw new Error("The wallet seed UTxO is gone; launch again from step 1.");
  const s = deriveScripts(d);
  const datum = walletDatum(s, [], { period: 0, accSpend: 0 }, [
    { address: changeAddress, amount: initialLovelace },
  ]);
  const parts: PartEntry[] = [
    authorizationParts(
      { kind: "script", hash: s.adminHash },
      { scriptCbor: s.admin.code },
    ),
    [...spenderScripts(s), s.funderLedger].map(registerWithdrawalScript),
    mint.plutus({
      script: s.wallet,
      redeemer: { data: (tx) => walletMintRedeemer(tx.output("wallet")) },
      assets: { [d.walletTokenName]: 1n },
    }),
    spend.pubKey({ utxo: toMeshUtxo(seed) }),
    output({
      label: "wallet",
      address: s.walletAddress,
      value: { lovelace: BigInt(initialLovelace), [s.walletUnit]: 1n },
      datum: { type: "inline", data: walletDatumToData(datum) },
    }),
    // funder_ledger credits the deployer only if their key signed.
    guard.pubKey({ keyHash: d.terms.drepPaymentKeyHash }),
    metadata({ metadataLabel: SCRIVEN_LABEL, value: deploymentToMetadata(d) }),
  ];
  return builder.build(await useReferenceScripts(parts, ctx.provider, d), {
    payer: wallet,
  });
}

/** Deposit `lovelace` into the vault, credited to the signing wallet's address. */
export async function buildDeposit(
  ctx: ScrivenContext,
  wallet: TxWallet,
  d: ScrivenDeployment,
  lovelace: number,
): Promise<BuiltTx> {
  const builder = new TxBuilder({ network: ctx.network, provider: ctx.provider });
  const { changeAddress } = await builder.readPayer(wallet);
  const s = deriveScripts(d);
  const vault = await fetchVault(ctx.provider, d);
  if (!vault) throw new Error("Vault not found");
  const now = await chainTime(ctx.provider);
  if (now >= d.terms.termStart) throw new Error("Funding has closed for this vault.");
  if (lovelace < d.terms.minDeposit) {
    throw new Error(`The minimum deposit is ${d.terms.minDeposit / 1e6} ADA.`);
  }
  const funders = vault.funders.some((f) => f.address === changeAddress)
    ? vault.funders.map((f) =>
        f.address === changeAddress ? { ...f, amount: f.amount + lovelace } : f,
      )
    : [...vault.funders, { address: changeAddress, amount: lovelace }];
  if (funders.length > d.terms.maxFunders) throw new Error("This vault has no room for another funder.");
  const until = Math.min(now + 10 * 60_000, d.terms.termStart - 1_000);
  const parts: PartEntry[] = [
    walletDepositParts({
      script: s.wallet,
      walletUtxo: vault.utxo,
      datum: walletDatum(s, vault.paid, vault.period, funders),
      deposit: [{ unit: "lovelace", quantity: String(lovelace) }],
      depositorScripts: [s.funderLedger],
    }),
    guard.pubKey({ keyHash: keyHashOf(changeAddress) }),
    validity({ until: slotTime(builder, until) }),
  ];
  return builder.build(await useReferenceScripts(parts, ctx.provider, d), {
    payer: wallet,
  });
}

export type VoteChoice = { action: GovActionId; vote: "yes" | "no" | "abstain" };

/** Vote and claim `perVote` per fresh action in one tx; `unsafe` lets tests force rejected payouts. */
/** Lovelace the vault output must keep after a claim: its min UTxO, with room for the new paid entries, plus a margin. */
export function vaultReserve(datumHex: string | undefined, newEntries: number, coinsPerByte = 4_310): number {
  const bytes = 160 + (datumHex?.length ?? 900) / 2 + 50 * newEntries + 160;
  return Math.ceil((bytes * coinsPerByte) / 100_000) * 100_000 + 300_000;
}

/** What a claim can pay: per vote, within the period cap, and never below the vault's own reserve. */
export function claimable(t: ScrivenTerms, fresh: number, room: number, vaultLovelace: number, reserve: number): number {
  return Math.max(0, Math.min(t.perVote * fresh, room, vaultLovelace - reserve));
}

export async function buildVoteAndClaim(
  ctx: ScrivenContext,
  wallet: TxWallet,
  d: ScrivenDeployment,
  votes: VoteChoice[],
  unsafe?: { omitVote?: boolean; payFor?: GovActionId[]; ignoreCap?: boolean; skipProtocolFee?: boolean },
): Promise<{ built: BuiltTx; paidFor: GovActionId[]; payout: number; protocolFee: number }> {
  const builder = new TxBuilder({ network: ctx.network, provider: ctx.provider });
  const { changeAddress } = await builder.readPayer(wallet);
  const s = deriveScripts(d);
  const t = d.terms;
  const vault = await fetchVault(ctx.provider, d);
  if (!vault) throw new Error("Vault not found");

  const now = await chainTime(ctx.provider);
  const from = slotTime(builder, Math.max(now - 20_000, t.termStart));
  const until = slotTime(
    builder,
    Math.min(now + 10 * 60_000, t.termEnd - 1_000, periodEnd(from, t.periodMs) - 1_000),
  );
  if (from >= until) throw new Error("Outside the pay term.");

  const kept = prune(vault.paid, from, t.retentionMs);
  // The ledger keeps a voter's votes sorted by action id, and vote_gate records them in that order.
  const eligible = votes
    .filter((v) => v.vote !== "abstain" || t.payAbstain)
    .sort((a, b) => compareActions(a.action, b.action));
  const fresh =
    unsafe?.payFor ??
    eligible
      .map((v) => v.action)
      .filter((a) => !kept.some((p) => sameAction(p.action, a)));
  if (fresh.length === 0) {
    throw new Error("Nothing to claim: these actions are already paid or not eligible.");
  }
  const periodNow = nextPeriodState(vault.period, from, t.periodMs, 0);
  const room = t.periodMaxSpend - periodNow.accSpend;
  const held = Number(vault.utxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? 0);
  const reserve = vaultReserve(vault.utxo.output.plutusData, fresh.length);
  const payout = unsafe?.ignoreCap ? t.perVote * fresh.length : claimable(t, fresh.length, room, held, reserve);
  if (room <= 0) throw new Error("This period's spending cap is used up.");
  const protocolFee = unsafe?.skipProtocolFee ? 0 : protocolFeeOwed(t, payout);
  if (payout - protocolFee < 1_000_000) throw new Error("The vault holds too little to pay this claim.");
  const paid =[...kept, ...fresh.map((action) => ({ action, paidAt: until }))];

  const change = vault.utxo.output.amount.map((a) =>
    a.unit === "lovelace"
      ? { unit: a.unit, quantity: String(BigInt(a.quantity) - BigInt(payout)) }
      : a,
  );
  const parts: PartEntry[] = [
    unsafe?.omitVote
      ? []
      : vote({
          voter: { drep: { type: t.drep.kind === "key" ? "KEY" : "SCRIPT", value: t.drep.hash } },
          votes: votes.map((v) => ({ action: v.action, vote: v.vote })),
        }),
    walletSpendParts({
      script: s.wallet,
      walletUtxo: vault.utxo,
      settingsUtxo: await fetchSettingsUtxo(ctx.provider, s),
      datum: walletDatum(
        s,
        paid,
        nextPeriodState(vault.period, from, t.periodMs, payout),
        vault.funders,
      ),
      payoutAddress: changeAddress,
      payoutAmount: [{ unit: "lovelace", quantity: String(payout - protocolFee) }],
      changeAmount: change,
      signers: [t.drepPaymentKeyHash],
      spenderScripts: spenderScripts(s),
      validFrom: from,
      validUntil: until,
    }),
    // Below the ledger's minimum UTxO the DRep's wallet tops the treasury output up to 1 ADA.
    protocolFee > 0
      ? output({
          address: t.protocolFee!.treasury,
          value: { lovelace: BigInt(Math.max(protocolFee, 1_000_000)) },
        })
      : [],
  ];
  const built = await builder.build(
    await useReferenceScripts(parts, ctx.provider, d),
    { payer: wallet },
  );
  return { built, paidFor: fresh, payout, protocolFee };
}

/** Fee a Close pays from the vault; fixed so refunds match the chain exactly. */
export const CLOSE_FEE = 1_000_000;

/** Anyone closes after the term: burn, unregister, refund pro rata; the keeper keeps the stake deposits. */
export async function buildClose(
  ctx: ScrivenContext,
  wallet: TxWallet,
  d: ScrivenDeployment,
): Promise<{ built: BuiltTx; refunds: { address: string; lovelace: bigint }[] }> {
  const builder = new TxBuilder({ network: ctx.network, provider: ctx.provider });
  const s = deriveScripts(d);
  const vault = await fetchVault(ctx.provider, d);
  if (!vault) throw new Error("Vault not found (already closed?)");
  const now = await chainTime(ctx.provider);
  if (now < d.terms.termEnd) throw new Error("The term has not ended yet.");
  // First slot boundary at or after termEnd.
  let from = slotTime(builder, d.terms.termEnd);
  if (from < d.terms.termEnd) from = slotTime(builder, d.terms.termEnd + 1_000);

  // Refunds are computed from `vault - fee`, so fix the fee and rebuild at Mesh's minimum, capped by max_close_fee.
  let fee = Math.min(CLOSE_FEE, d.terms.maxCloseFee);
  for (let attempt = 0; ; attempt++) {
    const refunds = refundShares(vault.funders, vault.lovelace - fee, d.terms.minPayout);
    const parts: PartEntry[] = [
      walletCloseParts({
        script: s.wallet,
        walletTokenName: d.walletTokenName,
        walletUtxo: vault.utxo,
        admin: { kind: "script", hash: s.adminHash },
        authorizer: { scriptCbor: s.admin.code },
        deregisterScripts: [...spenderScripts(s), s.funderLedger],
      }),
      validity({ from }),
      refunds.map((r) =>
        output({ address: r.address, value: { lovelace: r.lovelace } }),
      ),
    ];
    try {
      const built = await builder.build(
        await useReferenceScripts(parts, ctx.provider, d),
        { payer: wallet, fee: BigInt(fee) },
      );
      return { built, refunds };
    } catch (e) {
      const minFee = Number(
        (e as { details?: { minFee?: bigint } }).details?.minFee ?? NaN,
      );
      if (attempt > 2 || !Number.isFinite(minFee) || minFee <= fee) throw e;
      fee = Math.ceil(minFee / 1_000) * 1_000 + 5_000;
      if (fee > d.terms.maxCloseFee) {
        throw new Error(`Close needs a ${fee} lovelace fee, above max_close_fee.`);
      }
    }
  }
}

/** What Close would refund `address` from this vault now, with the same shares `scriven_admin` checks. */
export function estimatedRefund(
  terms: ScrivenTerms,
  funders: Funder[],
  lovelace: number,
  address: string,
  fee = Math.min(CLOSE_FEE, terms.maxCloseFee),
): bigint {
  return refundShares(funders, lovelace - fee, terms.minPayout).find((r) => r.address === address)?.lovelace ?? 0n;
}

/** Whether a funder entry belongs to this wallet: the same address, or the same stake key. */
export function sameOwner(a: string, b: string): boolean {
  if (a === b) return true;
  try {
    const x = deserializeAddress(a).stakeCredentialHash;
    return x !== "" && x === deserializeAddress(b).stakeCredentialHash;
  } catch {
    return false;
  }
}

/** Listed vaults whose term has ended and that are still open, so any keeper can close them now. */
export async function closableVaults(fetcher: IFetcher, listed: ListedVault[]): Promise<ListedVault[]> {
  const now = await chainTime(fetcher);
  const out: ListedVault[] = [];
  for (const l of listed) {
    if (l.deployment.terms.termEnd > now) continue;
    if (await fetchVault(fetcher, l.deployment)) out.push(l);
  }
  return out;
}

// --------------------------------------------------------------- registry

/** Metadata label under which launch step 2 publishes the deployment record. */
export const SCRIVEN_LABEL = 7741;

function deploymentToMetadata(d: ScrivenDeployment) {
  const json = JSON.stringify(d);
  const chunks: string[] = [];
  for (let i = 0; i < json.length; i += 64) chunks.push(json.slice(i, i + 64));
  return { v: 1, d: chunks };
}

function deploymentFromMetadata(m: unknown): ScrivenDeployment | null {
  const chunks = (m as { d?: unknown })?.d;
  if (!Array.isArray(chunks) || !chunks.every((c) => typeof c === "string")) return null;
  try {
    const d = JSON.parse(chunks.join("")) as ScrivenDeployment;
    if ((d.version !== 1 && d.version !== 2) || !d.walletSeed || !d.settingsSeed || !d.terms) return null;
    deriveScripts(d);
    return d;
  } catch {
    return null;
  }
}

/** A vault listed on chain: its id is the hash of its launch step 2 transaction. */
export type ListedVault = { id: string; deployment: ScrivenDeployment };

/** The deployment record a launch transaction published, or null. Verify the vault before trusting it. */
export async function fetchDeployment(
  fetcher: IFetcher,
  launchTxHash: string,
): Promise<ScrivenDeployment | null> {
  const rows = (await fetcher.get(`txs/${launchTxHash}/metadata`)) as {
    label: string;
    json_metadata: unknown;
  }[];
  const row = rows.find((r) => Number(r.label) === SCRIVEN_LABEL);
  return row ? deploymentFromMetadata(row.json_metadata) : null;
}

/** Every vault ever launched on this network, newest first. */
export async function listDeployments(fetcher: IFetcher): Promise<ListedVault[]> {
  const rows = (await fetcher.get(
    `metadata/txs/labels/${SCRIVEN_LABEL}?order=desc&count=100`,
  )) as { tx_hash: string; json_metadata: unknown }[];
  const out: ListedVault[] = [];
  for (const r of rows) {
    const deployment = deploymentFromMetadata(r.json_metadata);
    if (deployment) out.push({ id: r.tx_hash, deployment });
  }
  return out;
}

/** Reward address of a vault script's stake credential (for explorers). */
export function scriptRewardAddress(hash: string, networkId: 0 | 1): string {
  return serializeRewardAddress(hash, true, networkId);
}
