import { deserializeAddress, type TxWallet } from "@meshsdk/core";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, Check, Download, Loader2, RefreshCw, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";

import {
  buildClose,
  buildDeposit,
  drepId,
  buildVoteAndClaim,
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
import { TxStatus } from "../components/TxStatus";
import { Button, Field, inputClass, Notice } from "../components/ui";
import { ADA, ada, ctx, explorer, provider, short } from "../lib/chain";
import { useAsync, useNow } from "../lib/hooks";
import { useTx } from "../lib/tx";
import { activeProposals, drepRegistered, GOV_TYPE_LABEL, loadVault, type Phase, PHASE_LABEL, phaseOf } from "../lib/vaults";
import { type Connected, useWallet } from "../lib/wallet";

type Tab = "fund" | "vote" | "close" | "verify";
const TABS: { id: Tab; label: string }[] = [
  { id: "fund", label: "Fund" },
  { id: "vote", label: "Vote and claim" },
  { id: "close", label: "Close" },
  { id: "verify", label: "Verify" },
];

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
      <span className="flex-1">{children ?? "Connect a wallet to continue."}</span>
      <ConnectButton />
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
    return <Notice>Funding closed when the pay term opened on {new Date(d.terms.termStart).toLocaleString()}.</Notice>;
  }
  return (
    <div className="grid gap-5">
      <p className="text-muted">
        Your deposit is credited to the address that signs. At close you get back your share of whatever the DRep has not
        earned.
      </p>
      <Field label="Deposit, ADA" hint={`Minimum ${min} ADA. Funding closes in ${until(d.terms.termStart - Date.now())}.`}>
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
          className={inputClass}
          aria-invalid={!valid}
        />
      </Field>
      {mine && (
        <p className="text-sm text-muted">
          You have already put in <span className="tnum text-fg">{ada(mine.amount)} ADA</span>; this adds to it.
        </p>
      )}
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
  const payout = Math.min(fresh.length * t.perVote, room, vault.lovelace);

  if (phase === "funding") {
    return <Notice>Pay opens on {new Date(t.termStart).toLocaleString()}, in {until(t.termStart - Date.now())}.</Notice>;
  }
  if (phase !== "paying") return <Notice>The pay term has ended. Anyone can now close the vault.</Notice>;

  return (
    <div className="grid gap-5">
      {!wallet ? (
        <NeedWallet>Only this vault's DRep can claim. Connect their CIP-95 wallet.</NeedWallet>
      ) : !isDrep ? (
        <Notice tone="void">
          The connected wallet's DRep key is {wallet.drep ? short(wallet.drep.keyHash, 8, 6) : "not shared"}; this vault
          pays DRep {short(drepId(t.drep.hash, t.drep.kind === "script"), 10, 6)}. You can read the actions below, but only that DRep can claim.
        </Notice>
      ) : !isPayee ? (
        <Notice tone="void">Connect with the payment address that launched the vault: it is the Settings signer.</Notice>
      ) : registered.data === false ? (
        <Notice tone="void">This DRep key is not registered on chain yet, so its votes would be rejected.</Notice>
      ) : null}

      <div className="grid gap-2">
        <p className="font-display font-semibold">Live governance actions</p>
        {proposals.loading && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Reading proposals</p>}
        {proposals.error && <Notice tone="void">{proposals.error}</Notice>}
        {proposals.data?.length === 0 && <Notice>No governance action is open for voting right now.</Notice>}
        <ul className="grid gap-2">
          {proposals.data?.map((p) => {
            const key = `${p.txHash}#${p.index}`;
            const paid = paidKey.has(key);
            const pick = picks[key];
            return (
              <li key={key} className="grid gap-3 rounded-[12px] border border-line bg-bg/40 p-3.5 sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="truncate font-display font-medium">{p.title ?? GOV_TYPE_LABEL[p.type] ?? p.type}</p>
                  <a href={explorer.govAction(p.txHash, p.index)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-muted hover:text-fg">
                    {short(p.txHash, 10, 6)}#{p.index} <ArrowUpRight className="h-3 w-3" aria-hidden />
                  </a>
                  {paid && <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-[0.7rem] text-accent">Paid</span>}
                </div>
                <div className="flex gap-1.5" role="radiogroup" aria-label="Vote">
                  {CHOICES.map((c) => {
                    const on = pick === c;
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
                        className={`press rounded-[8px] border px-3 py-1.5 font-display text-sm capitalize transition-[background-color,color,border-color,opacity] duration-150 ${
                          on ? "border-fg bg-fg text-bg" : pick ? "border-line text-fg opacity-40" : "border-line-strong text-fg hover:bg-fg/5"
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-line-strong p-4">
        <div className="text-sm text-muted">
          <p>
            <span className="tnum text-fg">{fresh.length}</span> newly paid action{fresh.length === 1 ? "" : "s"},{" "}
            <span className="tnum text-fg">{ada(payout)}</span> ADA in the same transaction
          </p>
          {t.protocolFee && payout > 0 && (
            <p className="text-xs">
              You receive {ada(payout - protocolFeeOwed(t, payout))} ADA; {t.protocolFee.bps / 100}% ({ada(protocolFeeOwed(t, payout))} ADA) goes to
              the Scriven treasury, enforced by the vault's protocol_fee script.
            </p>
          )}
          <p className="text-xs">Room left this period: {ada(room)} ADA{t.payAbstain ? "" : ". Abstain votes are recorded but not paid."}</p>
        </div>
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
  return (
    <div className="grid gap-5">
      <p className="text-muted">
        After the term anyone can close the vault. The NFT burns, the scripts deregister, and every funder is paid their
        share in the same transaction. The closer keeps the returned script deposits.
      </p>
      <div className="grid gap-2">
        <p className="font-display font-semibold">Refunds at close (estimate)</p>
        <ul className="grid gap-1.5">
          {refunds.map((r) => (
            <li key={r.address} className="flex items-center justify-between gap-3 rounded-[10px] border border-dashed border-line-strong px-3 py-2">
              <span className="truncate font-mono text-xs text-muted">{short(r.address, 14, 8)}</span>
              <span className="font-display tnum">{ada(r.lovelace)} ADA</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted">
          Fee taken from the vault: about {ada(CLOSE_FEE)} ADA, never above {ada(d.terms.maxCloseFee)} ADA. Shares below{" "}
          {ada(d.terms.minPayout)} ADA go to the largest funder.
        </p>
      </div>
      {phase !== "ended" ? (
        <Notice>Closing opens on {new Date(d.terms.termEnd).toLocaleString()}, in {until(d.terms.termEnd - Date.now())}.</Notice>
      ) : !wallet ? (
        <NeedWallet>Connect any wallet to close the vault and pay the refunds.</NeedWallet>
      ) : (
        <Button
          variant="accent"
          disabled={["building", "signing", "submitting", "confirming"].includes(tx.step)}
          onClick={async () => {
            if (await tx.run(async () => (await buildClose(ctx, asTxWallet(wallet), d)).built)) onDone();
          }}
        >
          Close and refund everyone
        </Button>
      )}
      <TxStatus tx={tx} />
    </div>
  );
}

function VerifyPanel({ d, id }: { d: ScrivenDeployment; id: string }) {
  const result = useAsync(() => verifyVault(provider, d), [d]);
  const s = useMemo(() => deriveScripts(d), [d]);
  const scripts = [
    { k: "Smart wallet (library)", v: s.walletHash },
    { k: "scriven_admin", v: s.adminHash },
    { k: "vote_gate", v: s.voteGateHash },
    { k: "funder_ledger", v: s.funderLedgerHash },
    { k: "Period limit (library)", v: s.periodLimitHash },
    { k: "Fee cap (library)", v: s.feeCapHash },
    ...(s.protocolFeeHash ? [{ k: `protocol_fee (${d.terms.protocolFee!.bps / 100}%)`, v: s.protocolFeeHash }] : []),
    { k: "Settings policy (library)", v: s.settingsPolicy },
  ];
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `scriven-${id.slice(0, 10)}.json` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="grid gap-6">
      <p className="text-muted">
        Every script is re-derived in your browser from the public deployment record, then compared with what is on chain.
      </p>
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
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
        {scripts.map((r) => (
          <div key={r.k} className="contents">
            <dt className="text-sm text-muted">{r.k}</dt>
            <dd className="break-all font-mono text-xs leading-6">{r.v}</dd>
          </div>
        ))}
      </dl>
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
      <div>
        <p className="font-display font-semibold">Funders</p>
        <ul className="mt-3 grid gap-1.5">
          {vault.funders.map((f) => (
            <li key={f.address} className="flex items-center gap-3 text-sm">
              <a href={explorer.address(f.address)} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-mono text-xs text-muted hover:text-fg">
                {short(f.address, 14, 8)}
              </a>
              <span className="tnum">{ada(f.amount)} ADA</span>
              <span className="w-12 text-right text-xs text-muted tnum">{((f.amount / total) * 100).toFixed(1)}%</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="font-display font-semibold">Actions paid</p>
        {vault.paid.length === 0 ? (
          <p className="mt-3 text-sm text-muted">None yet. Pay is released only by votes.</p>
        ) : (
          <ul className="mt-3 grid gap-1.5">
            {vault.paid.map((p) => (
              <li key={`${p.action.txHash}#${p.action.index}`} className="flex items-center gap-3 text-sm">
                <a href={explorer.govAction(p.action.txHash, p.action.index)} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-mono text-xs text-muted hover:text-fg">
                  {short(p.action.txHash, 12, 6)}#{p.action.index}
                </a>
                <span className="text-xs text-muted">{new Date(p.paidAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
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
        <Notice tone="void">This vault could not be loaded: {error ?? "unknown error"}</Notice>
      </div>
    );
  }

  const { deployment: d, vault } = data;
  const phase = phaseOf(d, vault, now);
  const current: Tab = picked ? tab : phase === "funding" ? "fund" : phase === "paying" ? "vote" : phase === "ended" ? "close" : "verify";
  const state: ChequeState = phase === "funding" || (phase === "paying" && vault?.paid.length === 0) ? "void" : phase === "paying" ? "signed" : "cleared";

  return (
    <div className="mx-auto max-w-6xl px-5 py-10">
      <div className="mb-6 flex flex-wrap items-center gap-3 text-sm">
        <span className="font-display font-medium">{PHASE_LABEL[phase]}</span>
        <span className="text-muted">
          Term {new Date(d.terms.termStart).toLocaleString()} to {new Date(d.terms.termEnd).toLocaleString()}
        </span>
        <button type="button" onClick={reload} className="press ml-auto inline-flex items-center gap-1.5 text-muted hover:text-fg">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh
        </button>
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
          <Notice>This vault has been closed and its funds refunded. Its record stays on chain.</Notice>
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
                  {t.label}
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
