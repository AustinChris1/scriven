import { certificate, type TxWallet, TxBuilder } from "@meshsdk/core";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Coins,
  FileCog,
  Gauge,
  HandCoins,
  Hourglass,
  KeyRound,
  Loader2,
  Lock,
  MinusCircle,
  PauseCircle,
  PenLine,
  Percent,
  Repeat1,
  Stamp,
  Undo2,
  UploadCloud,
  UserPlus,
  Vote,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  buildLaunchStep1,
  buildLaunchStep2,
  buildPublishReferenceScripts,
  buildSeedSplit,
  MIN_RETENTION_MS,
  type ScrivenDeployment,
  type ScrivenTerms,
} from "@scriven";

import { Cheque } from "../components/Cheque";
import { ConnectButton } from "../components/Header";
import { TxStatus } from "../components/TxStatus";
import { Chip, Item, Stagger } from "../components/visual";
import { Button, Field, inputClass, Notice } from "../components/ui";
import { ADA, ada, ctx, errorMessage, NETWORK, provider } from "../lib/chain";
import { useAsync } from "../lib/hooks";
import { submitOrFind, useTx, waitForTx } from "../lib/tx";
import { drepRegistered } from "../lib/vaults";
import { type Connected, useWallet } from "../lib/wallet";

const STORE = "scriven.launch";
const TREASURY = import.meta.env.VITE_PROTOCOL_TREASURY as string | undefined;
const PROTOCOL_FEE = TREASURY ? { bps: Number(import.meta.env.VITE_PROTOCOL_FEE_BPS || 200), treasury: TREASURY } : undefined;
type Saved = { owner: string; deployment: ScrivenDeployment; initial: number };

const toLocal = (ms: number) => {
  const d = new Date(ms - new Date().getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
};
const fromLocal = (s: string) => new Date(s).getTime();
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const STAGE_ICON = [FileCog, UploadCloud, Stamp];
const STAGE_SHORT = ["Settings and admin", "Publish scripts", "Mint the vault"];

async function chainParams() {
  const p = (await provider.get("epochs/latest/parameters")) as {
    drep_deposit: string;
    gov_action_lifetime: string | number;
  };
  const g = (await provider.get("genesis")) as { epoch_length: number; slot_length: number };
  const epochMs = g.epoch_length * g.slot_length * 1000;
  return {
    drepDeposit: BigInt(p.drep_deposit),
    retentionMs: Math.max(MIN_RETENTION_MS, 2 * (Number(p.gov_action_lifetime) + 1) * epochMs),
  };
}

function RegisterDrep({ wallet, onDone }: { wallet: Connected; onDone(): void }) {
  const tx = useTx();
  const params = useAsync(chainParams, []);
  return (
    <div className="grid gap-3">
      <Notice tone="void" icon={UserPlus}>
        DRep key not registered on {NETWORK}{params.data ? `, deposit ${ada(params.data.drepDeposit, 0)} ADA (refundable)` : ""}
      </Notice>
      <Button
        variant="ghost"
        disabled={!params.data || tx.step === "building" || tx.step === "signing" || tx.step === "confirming"}
        onClick={async () => {
          const builder = new TxBuilder({ network: ctx.network, provider });
          const ok = await tx.run(() =>
            builder.build(
              [
                certificate.drepRegistration({
                  drep: { type: "KEY", value: wallet.drep!.keyHash },
                  deposit: params.data!.drepDeposit,
                }),
              ],
              { payer: wallet.api as unknown as TxWallet },
            ),
          );
          if (ok) onDone();
        }}
      >
        <UserPlus className="h-4 w-4" aria-hidden /> Register as a DRep
      </Button>
      <TxStatus tx={tx} />
    </div>
  );
}

type Stage = { label: string; state: "todo" | "active" | "done" };

export function Launch() {
  const { wallet } = useWallet();
  const navigate = useNavigate();
  const registered = useAsync(async () => (wallet?.drep ? drepRegistered(wallet.drep.id) : null), [wallet?.drep?.id]);
  const params = useAsync(chainParams, []);
  const tx = useTx();

  const now = Date.now();
  const [perVote, setPerVote] = useState("10");
  const [payAbstain, setPayAbstain] = useState(false);
  const [start, setStart] = useState(toLocal(now + 2 * 3_600_000));
  const [end, setEnd] = useState(toLocal(now + 8 * 86_400_000));
  const [minDeposit, setMinDeposit] = useState("10");
  const [periodCap, setPeriodCap] = useState("100");
  const [initial, setInitial] = useState("5");
  const [stages, setStages] = useState<Stage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(STORE) ?? "null");
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (saved && wallet && saved.owner !== wallet.address) setSaved(null);
  }, [saved, wallet]);

  const termStart = fromLocal(start);
  const termEnd = fromLocal(end);
  const terms: Omit<ScrivenTerms, "drepPaymentKeyHash"> | null =
    wallet?.drep && params.data
      ? {
          drep: { kind: "key", hash: wallet.drep.keyHash },
          payAbstain,
          perVote: Math.round(Number(perVote) * ADA),
          retentionMs: params.data.retentionMs,
          maxPaid: 60,
          termStart,
          termEnd,
          minDeposit: Math.round(Number(minDeposit) * ADA),
          maxFunders: 40,
          maxCloseFee: 3 * ADA,
          minPayout: 2 * ADA,
          periodMs: 30 * 86_400_000,
          periodMaxSpend: Math.round(Number(periodCap) * ADA),
          maxPayoutFee: 3 * ADA,
          ...(PROTOCOL_FEE && { protocolFee: PROTOCOL_FEE }),
        }
      : null;
  const problems = [
    !(Number(perVote) >= 1) && "Pay per vote must be at least 1 ADA.",
    !(termStart > now + 10 * 60_000) && "The term must start at least 10 minutes from now, so funders have time.",
    !(termEnd > termStart + 60 * 60_000) && "The term must last at least an hour.",
    !(Number(minDeposit) >= 2) && "The minimum deposit must be at least 2 ADA.",
    !(Number(periodCap) >= Number(perVote)) && "The 30-day cap must allow at least one vote.",
    !(Number(initial) >= 5) && "Start the vault with at least 5 ADA (it pays the vault's minimum UTxO).",
  ].filter(Boolean) as string[];

  const busy = stages !== null && !error && stages.some((s) => s.state !== "done");

  async function launch(resume?: Saved) {
    if (!wallet) return;
    const payer = wallet.api as unknown as TxWallet;
    setError(null);
    const list: Stage[] = [
      { label: "Launch Settings and register the admin script", state: resume ? "done" : "active" },
      { label: "Publish the vault's scripts for reference", state: resume ? "active" : "todo" },
      { label: "Mint the vault and record it on chain", state: "todo" },
    ];
    setStages([...list]);
    const mark = (i: number, state: Stage["state"]) => {
      list[i] = { ...list[i]!, state };
      setStages([...list]);
    };
    try {
      let d: ScrivenDeployment;
      const initialLovelace = resume?.initial ?? Math.round(Number(initial) * ADA);
      if (resume) {
        d = resume.deployment;
      } else {
        if (!terms) throw new Error("Connect a CIP-95 wallet first.");
        const split = await buildSeedSplit(ctx, payer);
        if (split) {
          await split.sign();
          await submitOrFind(split, wallet.api);
          await waitForTx(split.txHash);
          await pause(6000);
        }
        const out: { d?: ScrivenDeployment } = {};
        const hash = await tx.run(async () => {
          const r = await buildLaunchStep1(ctx, payer, terms);
          out.d = r.deployment;
          return r.built;
        });
        if (!hash || !out.d) throw new Error("Step 1 did not complete; see the message above.");
        d = out.d;
        const s: Saved = { owner: wallet.address, deployment: d, initial: initialLovelace };
        localStorage.setItem(STORE, JSON.stringify(s));
        setSaved(s);
        mark(0, "done");
        mark(1, "active");
        await pause(6000);
      }
      for (;;) {
        const next = await buildPublishReferenceScripts(ctx, payer, d);
        if (!next) break;
        await next.built.sign();
        await submitOrFind(next.built, wallet.api);
        await waitForTx(next.built.txHash);
        d = { ...d, referenceScripts: { ...d.referenceScripts, ...next.refs } };
        const s: Saved = { owner: wallet.address, deployment: d, initial: initialLovelace };
        localStorage.setItem(STORE, JSON.stringify(s));
        setSaved(s);
        await pause(6000);
      }
      mark(1, "done");
      mark(2, "active");
      const step2 = await buildLaunchStep2(ctx, payer, d, initialLovelace);
      await step2.sign();
      await submitOrFind(step2, wallet.api);
      await waitForTx(step2.txHash);
      mark(2, "done");
      localStorage.removeItem(STORE);
      navigate(`/vault/${step2.txHash}`);
    } catch (e) {
      console.error(e);
      setError(errorMessage(e));
    }
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-12 px-5 py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
      <div>
        <h1 className="font-display text-[clamp(2rem,4vw,3rem)] font-semibold tracking-[-0.03em]">Launch a vault</h1>
        <Stagger className="mt-4 flex flex-wrap gap-2">
          <Item><Chip icon={Lock}>Rules frozen at launch</Chip></Item>
          <Item><Chip icon={PenLine}>3 to 6 signatures</Chip></Item>
          <Item><span title="About 105 ADA stores the vault's scripts on chain for good; about 10 ADA returns at close"><Chip icon={Coins}>~120 ADA to launch</Chip></span></Item>
          {PROTOCOL_FEE && <Item><Chip icon={Percent} tone="accent">{PROTOCOL_FEE.bps / 100}% protocol fee</Chip></Item>}
        </Stagger>

        <div className="mt-8 grid gap-6">
          {!wallet ? (
            <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-line px-3.5 py-3 text-sm text-muted">
              <span className="flex flex-1 items-center gap-2"><KeyRound className="h-4 w-4" aria-hidden /> Your DRep wallet (CIP-95)</span>
              <ConnectButton />
            </div>
          ) : !wallet.drep ? (
            <Notice tone="void" icon={KeyRound}>No DRep key shared. Enable CIP-95 in {wallet.name}.</Notice>
          ) : registered.data === false ? (
            <RegisterDrep wallet={wallet} onDone={registered.reload} />
          ) : null}

          {saved && wallet && saved.owner === wallet.address && !busy && (
            <div className="grid gap-3 rounded-[12px] border border-accent/50 p-4">
              <p className="flex items-center gap-2 text-sm">
                <PauseCircle className="h-4 w-4 text-accent" aria-hidden /> Unfinished launch found
              </p>
              <div className="flex gap-2">
                <Button variant="accent" onClick={() => launch(saved)}>
                  Resume launch
                </Button>
                <Button variant="quiet" onClick={() => (localStorage.removeItem(STORE), setSaved(null))}>
                  Discard
                </Button>
              </div>
            </div>
          )}

          <fieldset disabled={busy} className="grid gap-5 sm:grid-cols-2">
            <Field label="Pay per vote, ADA" icon={Vote}>
              <input className={inputClass} inputMode="decimal" value={perVote} onChange={(e) => setPerVote(e.target.value)} />
            </Field>
            <Field label="Cap per 30 days, ADA" icon={Gauge}>
              <input className={inputClass} inputMode="decimal" value={periodCap} onChange={(e) => setPeriodCap(e.target.value)} />
            </Field>
            <Field label="Term starts" icon={CalendarClock} hint="Funding closes, pay opens">
              <input type="datetime-local" className={inputClass} value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="Term ends" icon={Hourglass} hint="Pay closes, refunds open">
              <input type="datetime-local" className={inputClass} value={end} onChange={(e) => setEnd(e.target.value)} />
            </Field>
            <Field label="Minimum deposit, ADA" icon={Coins}>
              <input className={inputClass} inputMode="decimal" value={minDeposit} onChange={(e) => setMinDeposit(e.target.value)} />
            </Field>
            <Field label="Your opening deposit, ADA" icon={HandCoins}>
              <input className={inputClass} inputMode="decimal" value={initial} onChange={(e) => setInitial(e.target.value)} />
            </Field>
            <label className="flex items-center gap-2.5 text-sm sm:col-span-2">
              <input type="checkbox" checked={payAbstain} onChange={(e) => setPayAbstain(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
              <MinusCircle className="h-4 w-4 text-muted" aria-hidden /> Pay Abstain votes too
            </label>
          </fieldset>

          {problems.length > 0 && (
            <ul className="grid gap-1 text-sm text-void">
              {problems.map((p) => (
                <li key={p} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  {p}
                </li>
              ))}
            </ul>
          )}

          <Button
            variant="accent"
            className="justify-self-start"
            disabled={!terms || problems.length > 0 || registered.data !== true || busy}
            onClick={() => launch()}
          >
            <Stamp className="h-4 w-4" aria-hidden /> Launch the vault
          </Button>

          {stages && (
            <ol className="grid grid-cols-3 gap-2">
              {stages.map((s, n) => {
                const Icon = STAGE_ICON[n]!;
                const on = s.state !== "todo";
                return (
                  <li
                    key={s.label}
                    title={s.label}
                    className={`grid justify-items-center gap-2 rounded-[12px] border p-3 text-center transition-colors duration-200 ${s.state === "done" ? "border-accent/50" : on ? "border-line-strong" : "border-line opacity-50"}`}
                  >
                    <span className={`grid h-10 w-10 place-items-center rounded-full ${s.state === "done" ? "bg-accent text-accent-fg" : "bg-fg/6"}`}>
                      {s.state === "done" ? (
                        <Check className="h-5 w-5" aria-hidden />
                      ) : s.state === "active" && !error ? (
                        <Loader2 className="h-5 w-5 animate-spin text-accent" aria-hidden />
                      ) : (
                        <Icon className="h-5 w-5 text-muted" aria-hidden />
                      )}
                    </span>
                    <span className="text-[0.8rem] leading-tight">{STAGE_SHORT[n]}</span>
                  </li>
                );
              })}
            </ol>
          )}
          <TxStatus tx={tx} />
          {error && <Notice tone="void">{error}</Notice>}
        </div>
      </div>

      <div className="lg:sticky lg:top-24 lg:self-start">
        <Cheque
          serial="DRAFT"
          payee={wallet?.drep?.id ?? "your DRep id"}
          amount={Number(perVote) > 0 ? Number(perVote).toFixed(2) : "0.00"}
          abstainPays={payAbstain}
          state="void"
          micr={`term ${new Date(termStart).toLocaleDateString()}  to  ${new Date(termEnd).toLocaleDateString()}`}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <Chip icon={Vote} tone="accent">Void until voted</Chip>
          <Chip icon={Repeat1}>Once per action</Chip>
          <Chip icon={Undo2}>Rest refunded</Chip>
        </div>
      </div>
    </div>
  );
}
