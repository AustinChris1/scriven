import { motion } from "framer-motion";
import { ArrowRight, BadgeCheck, CalendarRange, Link2, Percent, Plus, Search, ShieldCheck, UserCheck, Users, Vote } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { drepId } from "@scriven";

import { DigitCells } from "../components/DigitCells";
import { Mark } from "../components/Mark";
import { Chip } from "../components/visual";
import { ButtonLink, inputClass, Notice } from "../components/ui";
import { ada, NETWORK, short } from "../lib/format";
import { useAsync, useNow } from "../lib/hooks";
import { loadVaults, PHASE_LABEL, phaseOf, type Phase } from "../lib/vaults";

const PHASE_DOT: Record<Phase, string> = {
  funding: "bg-accent",
  paying: "bg-fg",
  ended: "bg-void",
  closed: "bg-line-strong",
};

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
