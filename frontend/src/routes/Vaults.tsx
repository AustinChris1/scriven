import { motion } from "framer-motion";
import { ArrowRight, BadgeCheck, CalendarRange, Coins, Hourglass, Link2, Percent, PieChart, Plus, Search, ShieldCheck, Undo2, UserCheck, Users, Vote, Wallet } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { drepId, estimatedRefund, sameOwner } from "@scriven";

import { DigitCells } from "../components/DigitCells";
import { Mark } from "../components/Mark";
import { Bar, Chip, Item, Stagger } from "../components/visual";
import { ButtonLink, inputClass, Notice } from "../components/ui";
import { ada, NETWORK, short } from "../lib/format";
import { useAsync, useNow } from "../lib/hooks";
import { loadVaults, PHASE_LABEL, phaseOf, type Phase, type VaultRow } from "../lib/vaults";
import { useWallet } from "../lib/wallet";

const PHASE_DOT: Record<Phase, string> = {
  funding: "bg-accent",
  paying: "bg-fg",
  ended: "bg-void",
  closed: "bg-line-strong",
};

function YourDeposits({ rows, now }: { rows: VaultRow[]; now: number }) {
  const { wallet } = useWallet();
  if (!wallet) return null;
  const mine = rows.flatMap((v) => {
    const f = v.vault?.funders.find((x) => sameOwner(x.address, wallet.address));
    if (!v.vault || !f) return [];
    const total = v.vault.funders.reduce((a, x) => a + x.amount, 0);
    const back = Number(estimatedRefund(v.deployment.terms, v.vault.funders, v.vault.lovelace, f.address));
    return [{ v, put: f.amount, share: f.amount / total, back, phase: phaseOf(v.deployment, v.vault, now) }];
  });
  const put = mine.reduce((a, m) => a + m.put, 0);
  const back = mine.reduce((a, m) => a + m.back, 0);

  return (
    <section className="mt-10 rounded-[16px] border border-line-strong bg-cheque/60 p-5" aria-label="Your deposits">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-display text-lg font-semibold">
          <Wallet className="h-4 w-4 text-accent" aria-hidden /> Your deposits
        </p>
        {mine.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <Chip icon={Coins}>{ada(put)} ADA in</Chip>
            <Chip icon={Undo2} tone="accent">~{ada(back)} ADA back now</Chip>
          </div>
        )}
      </div>
      {mine.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No open vault holds a deposit from this wallet.</p>
      ) : (
        <Stagger as="ul" className="mt-4 grid gap-2">
          {mine.map((m) => (
            <Item as="li" key={m.v.id}>
              <Link
                to={`/vault/${m.v.id}`}
                className="press grid gap-3 rounded-[12px] border border-line bg-bg/40 p-3.5 transition-colors duration-150 hover:border-accent sm:grid-cols-[1fr_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm">
                    <span className={`h-2 w-2 rounded-full ${PHASE_DOT[m.phase]}`} aria-hidden />
                    <span className="font-display font-medium">{PHASE_LABEL[m.phase]}</span>
                    <span className="font-mono text-xs text-muted">No. {short(m.v.id, 8, 6)}</span>
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Chip icon={Coins}>{ada(m.put)} in</Chip>
                    <Chip icon={PieChart}>{(m.share * 100).toFixed(1)}%</Chip>
                    {m.phase === "ended" && <Chip icon={Hourglass} tone="void">Anyone can close it now</Chip>}
                  </div>
                  <Bar share={m.share} className="mt-2.5 max-w-xs" />
                </div>
                <div className="grid justify-items-end gap-1" title="Vault balance minus a 1 ADA close fee, split pro rata. Payouts to the DRep lower it.">
                  <span className="flex items-center gap-1 text-[0.75rem] text-muted">
                    <Undo2 className="h-3 w-3" aria-hidden /> {m.phase === "ended" ? "Back at close" : "Back if closed now"}
                  </span>
                  <div className="flex items-center gap-2">
                    <DigitCells value={ada(m.back)} size="sm" />
                    <span className="font-display text-sm text-muted">ADA</span>
                  </div>
                </div>
              </Link>
            </Item>
          ))}
        </Stagger>
      )}
    </section>
  );
}

export function Vaults() {
  const { data, loading, error, reload } = useAsync(loadVaults, []);
  const now = useNow(30_000);
  const [lookup, setLookup] = useState("");
  const navigate = useNavigate();

  const open = (e: FormEvent) => {
    e.preventDefault();
    const id = lookup.trim().toLowerCase();
    if (/^[0-9a-f]{64}$/.test(id)) navigate(`/vault/${id}`);
  };

  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="font-display text-[clamp(2rem,4vw,3rem)] font-semibold tracking-[-0.03em]">Cheque book</h1>
          <div className="mt-3 flex flex-wrap gap-2">
            <Chip icon={Link2}>Read from {NETWORK}</Chip>
            <Chip icon={ShieldCheck}>Verify before you fund</Chip>
          </div>
        </div>
        <ButtonLink to="/launch" variant="ghost">
          <Plus className="h-4 w-4" aria-hidden /> Launch a vault
        </ButtonLink>
      </div>

      <form onSubmit={open} className="mt-8 flex max-w-xl gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            value={lookup}
            onChange={(e) => setLookup(e.target.value)}
            placeholder="Open by launch transaction hash"
            aria-label="Launch transaction hash"
            className={`${inputClass} pl-9 font-mono text-sm`}
          />
        </div>
        <button type="submit" className="press rounded-[10px] border border-line-strong px-3 hover:bg-fg/5" aria-label="Open vault">
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>

      {data && !loading && <YourDeposits rows={data} now={now} />}

      <div className="mt-10 grid gap-4">
        {loading &&
          Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-[14px] border border-line bg-cheque/60" />
          ))}
        {error && (
          <Notice tone="void">
            Could not read the chain: {error}{" "}
            <button type="button" onClick={reload} className="underline">
              Try again
            </button>
          </Notice>
        )}
        {!loading && !error && data?.length === 0 && (
          <div className="flex flex-col items-start gap-4 rounded-[14px] border border-dashed border-line-strong p-8">
            <Mark size={44} draw />
            <p className="font-display text-xl font-semibold">No vaults yet</p>
            <ButtonLink to="/launch">Launch a vault</ButtonLink>
          </div>
        )}
        {data?.map((v, n) => {
          const phase = phaseOf(v.deployment, v.vault, now);
          const t = v.deployment.terms;
          return (
            <motion.div
              key={v.id}
              initial={{ opacity: 0, transform: "translateY(8px)" }}
              animate={{ opacity: 1, transform: "translateY(0px)" }}
              transition={{ duration: 0.3, delay: Math.min(n, 8) * 0.05, ease: [0.23, 1, 0.32, 1] }}
            >
              <Link
                to={`/vault/${v.id}`}
                className="press grid gap-4 rounded-[14px] border border-line-strong bg-cheque p-5 transition-colors duration-150 hover:border-accent sm:grid-cols-[1fr_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm">
                    <span className={`h-2 w-2 rounded-full ${v.unreadable ? "bg-line-strong" : PHASE_DOT[phase]}`} aria-hidden />
                    <span className="font-display font-medium">{v.unreadable ? "State unavailable, open to retry" : PHASE_LABEL[phase]}</span>
                    <span className="font-mono text-xs text-muted">No. {short(v.id, 8, 6)}</span>
                  </p>
                  <p className="mt-2 flex items-center gap-1.5 truncate font-mono text-sm text-muted">
                    <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    {short(drepId(t.drep.hash, t.drep.kind === "script"), 10, 6)}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Chip icon={Vote}>{ada(t.perVote)} ADA / vote</Chip>
                    <Chip icon={Users}>{v.vault?.funders.length ?? 0}</Chip>
                    <Chip icon={BadgeCheck}>{v.vault?.paid.length ?? 0} paid</Chip>
                    <Chip icon={CalendarRange}>{new Date(t.termStart).toLocaleDateString()} to {new Date(t.termEnd).toLocaleDateString()}</Chip>
                    {t.protocolFee && <Chip icon={Percent}>{t.protocolFee.bps / 100}%</Chip>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <DigitCells value={ada(v.vault?.lovelace ?? 0)} size="sm" />
                  <span className="font-display text-sm text-muted">ADA</span>
                </div>
              </Link>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
