import { deserializeAddress, type TxWallet } from "@meshsdk/core";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  BadgeCheck,
  Check,
  CircleDollarSign,
  Coins,
  Cpu,
  Download,
  FileCode2,
  Flame,
  Gauge,
  HandCoins,
  History,
  Hourglass,
  KeyRound,
  Landmark,
  Link2,
  ListChecks,
  Loader2,
  Lock,
  type LucideIcon,
  MinusCircle,
  PenLine,
  Percent,
  Receipt,
  Scale,
  RefreshCw,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  Timer,
  Undo2,
  Unplug,
  UserX,
  Users,
  Vote,
  Wallet,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";

import {
  buildClose,
  buildDeposit,
  drepId,
  buildVoteAndClaim,
  termsProblems,
  claimable,
  vaultReserve,
  protocolFeeOwed,
  CLOSE_FEE,
  deriveScripts,
  nextPeriodState,
  refundShares,
  type ScrivenDeployment,
  type VaultState,
  type VoteChoice,
  verifyVault,
} from "@scriven";

import { Cheque, type ChequeState } from "../components/Cheque";
import { ConnectButton } from "../components/Header";
import { Mark } from "../components/Mark";
import { Bar, Chip, Item, PHASE_ICON, Reveal, Stagger, TermTimeline } from "../components/visual";
import { TxStatus } from "../components/TxStatus";
import { Button, Field, inputClass, Notice } from "../components/ui";
import { ADA, ada, ctx, explorer, provider, short } from "../lib/chain";
import { useAsync, useNow } from "../lib/hooks";
import { useTx } from "../lib/tx";
import { activeProposals, drepRegistered, GOV_TYPE_LABEL, loadVault, type Phase, PHASE_LABEL, phaseOf } from "../lib/vaults";
import { type Connected, useWallet } from "../lib/wallet";

type Tab = "fund" | "vote" | "close" | "verify";
const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "fund", label: "Fund", icon: Coins },
  { id: "vote", label: "Vote and claim", icon: Vote },
  { id: "close", label: "Close", icon: Undo2 },
  { id: "verify", label: "Verify", icon: ShieldCheck },
];

const CHOICE_ICON: Record<VoteChoice["vote"], LucideIcon> = { yes: ThumbsUp, no: ThumbsDown, abstain: MinusCircle };

const asTxWallet = (w: Connected) => w.api as unknown as TxWallet;

function until(ms: number): string {
  if (ms <= 0) return "now";
  const m = Math.floor(ms / 60_000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m % 60}m`;
  return `${Math.max(1, m)}m`;
}

function NeedWallet({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-line px-3.5 py-3 text-sm text-muted">
      <span className="flex-1">{children ?? "Connect a wallet"}</span>
      <ConnectButton />
    </div>
  );
}

/** Every rule a funder relies on, from the vault's public record. */
function Terms({ d }: { d: ScrivenDeployment }) {
  const t = d.terms;
  const unsafe = termsProblems(t);
  const rows: { icon: LucideIcon; k: string; v: string; hint: string }[] = [
    { icon: Vote, k: "Pay per vote", v: `${ada(t.perVote)} ADA`, hint: "Paid once per governance action" },
    { icon: Gauge, k: "30-day cap", v: `${ada(t.periodMaxSpend)} ADA`, hint: "Most the DRep can take in any 30 days" },
    { icon: History, k: "Memory", v: `${Math.round(t.retentionMs / 86_400_000)} days`, hint: "How long a paid action stays paid; longer than any action can be voted on" },
    { icon: Scale, k: "Smallest refund", v: `${ada(t.minPayout)} ADA`, hint: "Smaller shares go to the largest funder" },
    { icon: Receipt, k: "Close fee cap", v: `${ada(t.maxCloseFee)} ADA`, hint: "Most a Close may pay in fees" },
    { icon: MinusCircle, k: "Abstain pays", v: t.payAbstain ? "Yes" : "No", hint: "Yes and No always pay the same" },
    {
      icon: Percent,
      k: "Protocol fee",
      v: t.protocolFee ? `${t.protocolFee.bps / 100}%` : "None",
      hint: t.protocolFee ? `Of each payout, to ${short(t.protocolFee.treasury, 12, 6)}` : "No fee on this vault",
    },
    { icon: FileCode2, k: "Script version", v: `v${d.version}`, hint: d.version >= 2 ? "Limits enforced by the scripts" : "Earlier scripts; limits checked by Verify" },
  ];
  return (
    <div className="grid gap-2">
      <p className="flex items-center gap-2 font-display font-semibold">
        <ListChecks className="h-4 w-4 text-accent" aria-hidden /> Terms
        <span className="ml-auto">
          <Chip icon={unsafe.length ? X : ShieldCheck} tone={unsafe.length ? "void" : "accent"}>
            {unsafe.length ? "Unsafe terms" : "Within safe limits"}
          </Chip>
        </span>
      </p>
      <Stagger className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {rows.map((r) => (
          <Item key={r.k} className="grid gap-1 rounded-[10px] border border-line px-3 py-2.5" >
            <span title={r.hint} className="flex items-center gap-1.5 text-[0.72rem] text-muted">
              <r.icon className="h-3.5 w-3.5 shrink-0" aria-hidden /> {r.k}
            </span>
            <span className="font-display font-semibold tnum">{r.v}</span>
          </Item>
        ))}
      </Stagger>
    </div>
  );
}

function FundPanel({ d, vault, phase, onDone }: { d: ScrivenDeployment; vault: VaultState; phase: Phase; onDone(): void }) {
  const { wallet } = useWallet();
  const tx = useTx();
  const min = d.terms.minDeposit / ADA;
  const [amount, setAmount] = useState(String(Math.max(min, 10)));
  const lovelace = Math.round(Number(amount) * ADA);
  const valid = Number.isFinite(lovelace) && lovelace >= d.terms.minDeposit;
  const mine = wallet ? vault.funders.find((f) => f.address === wallet.address) : undefined;

  if (phase !== "funding") {
    return <Notice icon={Lock}>Funding closed {new Date(d.terms.termStart).toLocaleString()}</Notice>;
  }
  const presets = [...new Set([min, 10, 25, 50].filter((v) => v >= min))];
  return (
    <div className="grid gap-5">
      <Terms d={d} />
      <div className="flex flex-wrap gap-2">
        <Chip icon={PenLine}>Credited to your signature</Chip>
        <Chip icon={Undo2}>Unearned share refunded</Chip>
        <Chip icon={Timer} tone="accent">Closes in {until(d.terms.termStart - Date.now())}</Chip>
      </div>
      <Field label="Deposit, ADA" icon={Coins} hint={`Min ${min} ADA`}>
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
          className={inputClass}
          aria-invalid={!valid}
        />
      </Field>
      <div className="flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setAmount(String(p))}
            className={`press rounded-full border px-3 py-1 font-display text-sm tnum transition-colors duration-150 ${Number(amount) === p ? "border-fg bg-fg text-bg" : "border-line-strong hover:bg-fg/5"}`}
          >
            {p}
          </button>
        ))}
      </div>
      {mine && <Chip icon={CircleDollarSign} tone="accent">You hold {ada(mine.amount)} ADA here</Chip>}
      {!wallet ? (
        <NeedWallet />
      ) : (
        <Button
          variant="accent"
          disabled={!valid || ["building", "signing", "submitting", "confirming"].includes(tx.step)}
          onClick={async () => {
            if (await tx.run(() => buildDeposit(ctx, asTxWallet(wallet), d, lovelace))) onDone();
          }}
        >
          Deposit {valid ? ada(lovelace) : ""} ADA
        </Button>
      )}
      <TxStatus tx={tx} />
    </div>
  );
}

const CHOICES: VoteChoice["vote"][] = ["yes", "no", "abstain"];

function VotePanel({ d, vault, phase, onDone }: { d: ScrivenDeployment; vault: VaultState; phase: Phase; onDone(): void }) {
  const { wallet } = useWallet();
  const t = d.terms;
  const tx = useTx();
  const proposals = useAsync(() => activeProposals(), []);
  const registered = useAsync(async () => (wallet?.drep ? drepRegistered(wallet.drep.id) : false), [wallet?.drep?.id]);
  const [picks, setPicks] = useState<Record<string, VoteChoice["vote"]>>({});

  const isDrep = !!wallet?.drep && wallet.drep.keyHash === t.drep.hash;
  const isPayee = !!wallet && deserializeAddress(wallet.address).pubKeyHash === t.drepPaymentKeyHash;
  const paidKey = new Set(vault.paid.map((p) => `${p.action.txHash}#${p.action.index}`));
  const votes: VoteChoice[] = Object.entries(picks).map(([k, vote]) => {
    const [txHash, index] = k.split("#");
    return { action: { txHash: txHash!, index: Number(index) }, vote };
  });
  const fresh = votes.filter(
    (v) => (v.vote !== "abstain" || t.payAbstain) && !paidKey.has(`${v.action.txHash}#${v.action.index}`),
  );
  const period = nextPeriodState(vault.period, Date.now(), t.periodMs, 0);
  const room = Math.max(0, t.periodMaxSpend - period.accSpend);
  const reserve = vaultReserve(vault.utxo.output.plutusData, fresh.length);
  const payout = claimable(t, fresh.length, room, vault.lovelace, reserve);
  const short_ = fresh.length * t.perVote > Math.min(room, vault.lovelace - reserve);

  if (phase === "funding") {
    return <Notice icon={Timer}>Pay opens in {until(t.termStart - Date.now())}</Notice>;
  }
  if (phase !== "paying") return <Notice icon={Hourglass}>Term over. Anyone can close.</Notice>;

  const fee = protocolFeeOwed(t, payout);
  return (
    <div className="grid gap-5">
      {!wallet ? (
        <NeedWallet>
          <span className="inline-flex items-center gap-1.5"><Vote className="h-4 w-4" aria-hidden /> This vault's DRep only</span>
        </NeedWallet>
      ) : !isDrep ? (
        <Notice tone="void" icon={UserX}>
          Not this vault's DRep. Pays <span className="font-mono">{short(drepId(t.drep.hash, t.drep.kind === "script"), 10, 6)}</span>
        </Notice>
      ) : !isPayee ? (
        <Notice tone="void" icon={KeyRound}>Use the address that launched this vault</Notice>
      ) : registered.data === false ? (
        <Notice tone="void" icon={UserX}>DRep key not registered yet</Notice>
      ) : null}

      <div className="grid gap-2">
        <p className="flex items-center gap-2 font-display font-semibold"><Landmark className="h-4 w-4 text-accent" aria-hidden /> Live governance actions</p>
        {proposals.loading && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Reading proposals</p>}
        {proposals.error && <Notice tone="void">{proposals.error}</Notice>}
        {proposals.data?.length === 0 && <Notice icon={Landmark}>No open actions right now</Notice>}
        <Stagger as="ul" className="grid gap-2">
          {proposals.data?.map((p) => {
            const key = `${p.txHash}#${p.index}`;
            const paid = paidKey.has(key);
            const pick = picks[key];
            return (
              <Item as="li" key={key} className="grid gap-3 rounded-[12px] border border-line bg-bg/40 p-3.5 sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="truncate font-display font-medium">{p.title ?? GOV_TYPE_LABEL[p.type] ?? p.type}</p>
                  <a href={explorer.govAction(p.txHash, p.index)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-muted hover:text-fg">
                    {short(p.txHash, 10, 6)}#{p.index} <ArrowUpRight className="h-3 w-3" aria-hidden />
                  </a>
                  {paid && (
                    <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[0.7rem] text-accent">
                      <BadgeCheck className="h-3 w-3" aria-hidden /> Paid
                    </span>
                  )}
                </div>
                <div className="flex gap-1.5" role="radiogroup" aria-label="Vote">
                  {CHOICES.map((c) => {
                    const on = pick === c;
                    const Icon = CHOICE_ICON[c];
                    return (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() =>
                          setPicks((s) => {
                            const n = { ...s };
                            if (on) delete n[key];
                            else n[key] = c;
                            return n;
                          })
                        }
                        className={`press inline-flex items-center gap-1.5 rounded-[8px] border px-3 py-1.5 font-display text-sm capitalize transition-[background-color,color,border-color,opacity] duration-150 ${
                          on ? "border-fg bg-fg text-bg" : pick ? "border-line text-fg opacity-40" : "border-line-strong text-fg hover:bg-fg/5"
                        }`}
                        title={c === "abstain" && !t.payAbstain ? "Recorded, not paid" : undefined}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden />
                        {c}
                      </button>
                    );
                  })}
                </div>
              </Item>
            );
          })}
        </Stagger>
      </div>

      {fresh.length > 0 && short_ && (
        <Notice tone="void" icon={Coins}>
          {payout === room
            ? `${fresh.length} votes are worth ${ada(fresh.length * t.perVote)} ADA, but the 30-day cap allows ${ada(payout)} ADA now.`
            : `${fresh.length} votes are worth ${ada(fresh.length * t.perVote)} ADA, but the vault can only spare ${ada(payout)} ADA: it must keep ${ada(reserve)} ADA to stay on chain.`}{" "}
          These votes will count as paid, so pick fewer to keep more for refunds.
        </Notice>
      )}
      <div className="grid gap-4 rounded-[12px] border border-line-strong p-4">
        <div className="grid grid-cols-3 gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-[0.75rem] text-muted"><Vote className="h-3.5 w-3.5" aria-hidden /> Actions</p>
            <p className="font-display text-2xl font-semibold tnum">{fresh.length}</p>
          </div>
          <div>
            <p className="flex items-center gap-1.5 text-[0.75rem] text-muted"><Wallet className="h-3.5 w-3.5" aria-hidden /> You get</p>
            <p className="font-display text-2xl font-semibold tnum">{ada(payout - fee)}</p>
          </div>
          <div>
            <p className="flex items-center gap-1.5 text-[0.75rem] text-muted"><Percent className="h-3.5 w-3.5" aria-hidden /> Fee</p>
            <p className="font-display text-2xl font-semibold tnum text-muted">{t.protocolFee ? ada(fee) : "none"}</p>
          </div>
        </div>
        {t.protocolFee && payout > 0 && (
          <div className="flex h-2 overflow-hidden rounded-full bg-line" title={`${t.protocolFee.bps / 100}% to the Scriven treasury, enforced on chain`}>
            <div className="h-full bg-accent" style={{ flexGrow: payout - fee }} />
            <div className="h-full bg-fg/50" style={{ flexGrow: fee }} />
          </div>
        )}
        <div className="grid gap-1.5">
          <p className="flex items-center justify-between text-[0.75rem] text-muted">
            <span className="flex items-center gap-1.5"><Gauge className="h-3.5 w-3.5" aria-hidden /> Period cap left</span>
            <span className="tnum">{ada(room)} / {ada(t.periodMaxSpend)} ADA</span>
          </p>
          <Bar share={room / t.periodMaxSpend} />
        </div>
      </div>
      <div className="flex justify-end">
        <Button
          variant="accent"
          disabled={!wallet || !isDrep || !isPayee || votes.length === 0 || fresh.length === 0 || ["building", "signing", "submitting", "confirming"].includes(tx.step)}
          onClick={async () => {
            if (!wallet) return;
            if (await tx.run(async () => (await buildVoteAndClaim(ctx, asTxWallet(wallet), d, votes)).built)) {
              setPicks({});
              onDone();
            }
          }}
        >
          Vote and claim
        </Button>
      </div>
      <TxStatus tx={tx} />
    </div>
  );
}

function ClosePanel({ d, vault, phase, onDone }: { d: ScrivenDeployment; vault: VaultState; phase: Phase; onDone(): void }) {
  const { wallet } = useWallet();
  const tx = useTx();
  const refunds = useMemo(
    () => refundShares(vault.funders, vault.lovelace - Math.min(CLOSE_FEE, d.terms.maxCloseFee), d.terms.minPayout),
    [vault, d],
  );
  const pot = refunds.reduce((a, r) => a + Number(r.lovelace), 0) || 1;
  const steps = [
    { icon: Flame, t: "NFT burns" },
    { icon: Unplug, t: "Scripts retire" },
    { icon: Users, t: "Funders refunded" },
    { icon: HandCoins, t: "Closer keeps deposits" },
  ];
  return (
    <div className="grid gap-6">
      <Stagger className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {steps.map((s, n) => (
          <Item key={s.t} className="flex items-center gap-2 rounded-[10px] border border-line px-3 py-2.5 text-sm">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent/15 font-display text-[0.7rem] text-accent">{n + 1}</span>
            <s.icon className="h-4 w-4 shrink-0 text-muted" aria-hidden />
            <span className="min-w-0 truncate">{s.t}</span>
          </Item>
        ))}
      </Stagger>
      <div className="grid gap-2">
        <p className="flex items-center gap-2 font-display font-semibold"><Undo2 className="h-4 w-4 text-accent" aria-hidden /> Refunds at close</p>
        <ul className="grid gap-2.5">
          {refunds.map((r) => (
            <li key={r.address} className="grid gap-1">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate font-mono text-xs text-muted">{short(r.address, 14, 8)}</span>
                <span className="font-display tnum">{ada(r.lovelace)} ADA</span>
              </div>
              <Bar share={Number(r.lovelace) / pot} />
            </li>
          ))}
        </ul>
        <p className="flex items-center gap-1.5 text-xs text-muted" title={`Shares below ${ada(d.terms.minPayout)} ADA go to the largest funder`}>
          <Receipt className="h-3.5 w-3.5" aria-hidden /> Fee about {ada(CLOSE_FEE)} ADA, cap {ada(d.terms.maxCloseFee)}
        </p>
      </div>
      {phase !== "ended" ? (
        <Notice icon={Timer}>Opens in {until(d.terms.termEnd - Date.now())}</Notice>
      ) : !wallet ? (
        <NeedWallet>Any wallet can close</NeedWallet>
      ) : (
        <Button
          variant="accent"
          disabled={["building", "signing", "submitting", "confirming"].includes(tx.step)}
          onClick={async () => {
            if (await tx.run(async () => (await buildClose(ctx, asTxWallet(wallet), d)).built)) onDone();
          }}
        >
          <Undo2 className="h-4 w-4" aria-hidden /> Close and refund everyone
        </Button>
      )}
      <TxStatus tx={tx} />
    </div>
  );
}

function VerifyPanel({ d, id }: { d: ScrivenDeployment; id: string }) {
  const result = useAsync(() => verifyVault(provider, d), [d]);
  const s = useMemo(() => deriveScripts(d), [d]);
  const scripts: { k: string; v: string; icon: typeof Vote; lib?: boolean }[] = [
    { k: "Smart wallet", v: s.walletHash, icon: Wallet, lib: true },
    { k: "scriven_admin", v: s.adminHash, icon: Lock },
    { k: "vote_gate", v: s.voteGateHash, icon: Vote },
    { k: "funder_ledger", v: s.funderLedgerHash, icon: Users },
    { k: "Period limit", v: s.periodLimitHash, icon: Gauge, lib: true },
    { k: "Fee cap", v: s.feeCapHash, icon: Receipt, lib: true },
    ...(s.protocolFeeHash ? [{ k: `protocol_fee ${d.terms.protocolFee!.bps / 100}%`, v: s.protocolFeeHash, icon: Percent }] : []),
    { k: "Settings policy", v: s.settingsPolicy, icon: KeyRound, lib: true },
  ];
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `scriven-${id.slice(0, 10)}.json` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap gap-2">
        <Chip icon={Cpu}>Re-derived in your browser</Chip>
        <Chip icon={Link2}>Compared with the chain</Chip>
        {result.data && (
          <Chip icon={result.data.checks.every((c) => c.ok) ? ShieldCheck : X} tone={result.data.checks.every((c) => c.ok) ? "accent" : "void"}>
            {result.data.checks.filter((c) => c.ok).length}/{result.data.checks.length} checks pass
          </Chip>
        )}
      </div>
      <Terms d={d} />
      <ul className="grid gap-2">
        {result.loading && <li className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Checking the chain</li>}
        {result.error && <Notice tone="void">{result.error}</Notice>}
        {result.data?.checks.map((c, n) => (
          <motion.li
            key={c.label}
            initial={{ opacity: 0, transform: "translateY(4px)" }}
            animate={{ opacity: 1, transform: "translateY(0px)" }}
            transition={{ duration: 0.25, delay: n * 0.06, ease: [0.23, 1, 0.32, 1] }}
            className="flex items-start gap-2.5"
          >
            {c.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-label="passed" /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-void" aria-label="failed" />}
            <span className={c.ok ? "" : "text-void"}>{c.label}</span>
          </motion.li>
        ))}
      </ul>
      <Stagger className="grid gap-2 sm:grid-cols-2">
        {scripts.map((r) => (
          <Item key={r.k} className="grid gap-1 rounded-[10px] border border-line px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-sm">
              <r.icon className="h-3.5 w-3.5 text-accent" aria-hidden />
              <span className={r.lib ? "" : "font-mono"}>{r.k}</span>
              <span className={`ml-auto rounded-full px-1.5 py-px text-[0.65rem] ${r.lib ? "bg-fg/8 text-muted" : "bg-accent/15 text-accent"}`}>{r.lib ? "library" : "new"}</span>
            </p>
            <p className="break-all font-mono text-[0.7rem] leading-5 text-muted">{r.v}</p>
          </Item>
        ))}
      </Stagger>
      <div className="flex flex-wrap gap-3">
        <Button variant="ghost" onClick={download}>
          <Download className="h-4 w-4" aria-hidden /> Deployment record
        </Button>
        <Button variant="ghost" onClick={result.reload}>
          <RefreshCw className="h-4 w-4" aria-hidden /> Check again
        </Button>
        <a className="press inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2.5 font-display text-[0.95rem] text-muted hover:text-fg" href={explorer.tx(id)} target="_blank" rel="noreferrer">
          Launch transaction <ArrowUpRight className="h-4 w-4" aria-hidden />
        </a>
      </div>
    </div>
  );
}

function Ledger({ vault }: { vault: VaultState }) {
  const total = vault.funders.reduce((a, f) => a + f.amount, 0) || 1;
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Reveal>
        <p className="flex items-center gap-2 font-display font-semibold">
          <Users className="h-4 w-4 text-accent" aria-hidden /> Funders <span className="text-sm font-normal text-muted tnum">{vault.funders.length}</span>
        </p>
        <ul className="mt-3 grid gap-3">
          {vault.funders.map((f) => (
            <li key={f.address} className="grid gap-1">
              <div className="flex items-center gap-3 text-sm">
                <a href={explorer.address(f.address)} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-mono text-xs text-muted hover:text-fg">
                  {short(f.address, 14, 8)}
                </a>
                <span className="tnum">{ada(f.amount)} ADA</span>
                <span className="w-12 text-right text-xs text-muted tnum">{((f.amount / total) * 100).toFixed(1)}%</span>
              </div>
              <Bar share={f.amount / total} tone="fg" />
            </li>
          ))}
        </ul>
      </Reveal>
      <Reveal delay={0.08}>
        <p className="flex items-center gap-2 font-display font-semibold">
          <BadgeCheck className="h-4 w-4 text-accent" aria-hidden /> Actions paid <span className="text-sm font-normal text-muted tnum">{vault.paid.length}</span>
        </p>
        {vault.paid.length === 0 ? (
          <div className="mt-3 flex items-center gap-3 rounded-[10px] border border-dashed border-line-strong px-4 py-5 text-sm text-muted">
            <Mark size={30} draw />
            Waiting for a vote
          </div>
        ) : (
          <ul className="mt-3 grid gap-1.5">
            {vault.paid.map((p) => (
              <li key={`${p.action.txHash}#${p.action.index}`} className="flex items-center gap-2.5 text-sm">
                <Check className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                <a href={explorer.govAction(p.action.txHash, p.action.index)} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-mono text-xs text-muted hover:text-fg">
                  {short(p.action.txHash, 12, 6)}#{p.action.index}
                </a>
                <span className="text-xs text-muted">{new Date(p.paidAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </Reveal>
    </div>
  );
}

export function Vault() {
  const { id = "" } = useParams();
  const { data, loading, error, reload } = useAsync(() => loadVault(id), [id]);
  const now = useNow(15_000);
  const [tab, setTab] = useState<Tab>("verify");
  const [picked, setPicked] = useState(false);

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-6xl px-5 py-16">
        <div className="h-72 animate-pulse rounded-[14px] border border-line bg-cheque/60" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-16">
        <Notice tone="void">Vault not loaded: {error ?? "unknown error"}</Notice>
        <Button variant="ghost" className="mt-3" onClick={reload}>
          <RefreshCw className="h-4 w-4" aria-hidden /> Try again
        </Button>
      </div>
    );
  }

  const { deployment: d, vault } = data;
  const phase = phaseOf(d, vault, now);
  const current: Tab = picked ? tab : phase === "funding" ? "fund" : phase === "paying" ? "vote" : phase === "ended" ? "close" : "verify";
  const state: ChequeState = phase === "funding" || (phase === "paying" && vault?.paid.length === 0) ? "void" : phase === "paying" ? "signed" : "cleared";

  return (
    <div className="mx-auto max-w-6xl px-5 py-10">
      <div className="mb-6 grid gap-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Chip icon={PHASE_ICON[phase]} tone={phase === "closed" ? "muted" : "accent"}>{PHASE_LABEL[phase]}</Chip>
          <button type="button" onClick={reload} className="press ml-auto inline-flex items-center gap-1.5 text-muted hover:text-fg" aria-label="Refresh">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh
          </button>
        </div>
        {phase !== "closed" && <TermTimeline start={d.terms.termStart} end={d.terms.termEnd} now={now} phase={phase} />}
      </div>

      <Cheque
        serial={short(id, 10, 6)}
        payee={drepId(d.terms.drep.hash, d.terms.drep.kind === "script")}
        amount={ada(d.terms.perVote)}
        amountNote={`ADA per vote, once per action${d.terms.payAbstain ? ", Abstain included" : ""}${d.terms.protocolFee ? `, ${d.terms.protocolFee.bps / 100}% protocol fee` : ""}`}
        abstainPays={d.terms.payAbstain}
        state={state}
        stamp={phase === "closed" ? "Closed" : phase === "ended" ? "Term over" : "Cleared"}
        stampDelay={0.4}
        stub={{
          title: "Counterfoil",
          lines: [
            { k: "Held now", v: `${ada(vault?.lovelace ?? 0)} ADA` },
            { k: "Funders", v: vault?.funders.length ?? 0 },
            { k: "Actions paid", v: vault?.paid.length ?? 0 },
            { k: "Cap per period", v: `${ada(d.terms.periodMaxSpend)} ADA` },
          ],
        }}
        micr={`wallet ${short(deriveScripts(d).walletHash, 8, 6)}  :  launch ${short(id, 8, 6)}  :  7741`}
      />

      {!vault ? (
        <div className="mt-10 grid gap-6">
          <Notice icon={Lock}>Closed and refunded. The record stays on chain.</Notice>
          <VerifyPanel d={d} id={id} />
        </div>
      ) : (
        <>
          <div className="mt-10 border-b border-line" role="tablist" aria-label="Vault actions">
            <div className="flex gap-1 overflow-x-auto">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  type="button"
                  aria-selected={current === t.id}
                  onClick={() => (setTab(t.id), setPicked(true))}
                  className={`relative shrink-0 whitespace-nowrap px-3 pb-3 pt-1 font-display sm:px-3.5 text-[0.98rem] transition-colors duration-150 ${current === t.id ? "text-fg" : "text-muted hover:text-fg"}`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <t.icon className={`h-4 w-4 ${current === t.id ? "text-accent" : ""}`} aria-hidden />
                    {t.label}
                  </span>
                  {current === t.id && (
                    <motion.span layoutId="tab-ink" className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-accent" transition={{ type: "spring", duration: 0.35, bounce: 0.15 }} />
                  )}
                </button>
              ))}
            </div>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={current}
              role="tabpanel"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="max-w-3xl py-8"
            >
              {current === "fund" && <FundPanel d={d} vault={vault} phase={phase} onDone={reload} />}
              {current === "vote" && <VotePanel d={d} vault={vault} phase={phase} onDone={reload} />}
              {current === "close" && <ClosePanel d={d} vault={vault} phase={phase} onDone={reload} />}
              {current === "verify" && <VerifyPanel d={d} id={id} />}
            </motion.div>
          </AnimatePresence>
          <div className="border-t border-line py-10">
            <Ledger vault={vault} />
          </div>
        </>
      )}
    </div>
  );
}
