import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

import { DigitCells } from "./DigitCells";
import { Guilloche } from "./Guilloche";
import { Mark, S_PATH } from "./Mark";

export type ChequeState = "void" | "signed" | "cleared";
export type VoteMark = "yes" | "no" | "abstain" | null;

const CHOICES: { id: Exclude<VoteMark, null>; label: string }[] = [
  { id: "yes", label: "Yes" },
  { id: "no", label: "No" },
  { id: "abstain", label: "Abstain" },
];

export type StubLine = { k: string; v: ReactNode };

export function Cheque({
  serial,
  payee,
  amount,
  amountNote = "ADA per vote, once per governance action",
  vote = null,
  abstainPays = false,
  state,
  stub,
  micr,
  stamp = "Cleared",
  stampTone = "accent",
  stampDelay = 1.2,
  className = "",
}: {
  serial: string;
  payee: ReactNode;
  amount: string;
  amountNote?: string;
  vote?: VoteMark;
  abstainPays?: boolean;
  state: ChequeState;
  stub?: { title: string; lines: StubLine[] };
  micr?: string;
  stamp?: string;
  stampTone?: "accent" | "void";
  stampDelay?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const signed = state !== "void";
  return (
    <div
      className={`relative isolate overflow-hidden rounded-[14px] border border-line-strong bg-cheque text-fg shadow-[0_18px_40px_-24px_rgb(15_27_45/0.45),0_2px_6px_-2px_rgb(15_27_45/0.12)] ${className}`}
    >
      <Guilloche />
      <div className={`relative grid grid-cols-[minmax(0,1fr)] ${stub ? "md:grid-cols-[13.5rem_minmax(0,1fr)]" : ""}`}>
        {stub && (
          <aside className="relative hidden border-r border-dashed border-line-strong p-5 md:block">
            <p className="font-display text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-muted">
              {stub.title}
            </p>
            <dl className="mt-4 space-y-3">
              {stub.lines.map((l) => (
                <div key={l.k}>
                  <dt className="text-[0.72rem] text-muted">{l.k}</dt>
                  <dd className="font-display text-[0.95rem] font-medium tnum">{l.v}</dd>
                </div>
              ))}
            </dl>
            {/* perforation holes */}
            <div className="absolute -right-[5px] top-0 flex h-full flex-col justify-around" aria-hidden>
              {Array.from({ length: 9 }, (_, i) => (
                <span key={i} className="block h-[9px] w-[9px] rounded-full bg-bg" />
              ))}
            </div>
          </aside>
        )}

        <div className="@container relative min-w-0 p-5 sm:p-7">
          <header className="flex items-start justify-between gap-4">
            <span className="inline-flex items-center gap-2">
              <Mark size={26} />
              <span className="font-display text-[0.78rem] font-semibold uppercase tracking-[0.16em]">
                Scriven vault
              </span>
            </span>
            <span className="text-right">
              <span className="block font-mono text-[0.72rem] text-muted">No. {serial}</span>
              <span className="block text-[0.7rem] text-muted">Valid only with a Conway vote</span>
            </span>
          </header>

          <div className="mt-6 grid gap-1">
            <span className="font-display text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-muted">
              Pay to the DRep
            </span>
            <span className="truncate border-b border-line-strong pb-1 font-mono text-[0.95rem] sm:text-base">
              {payee}
            </span>
          </div>

          <div className="mt-5 flex flex-wrap items-end gap-x-4 gap-y-2">
            <div className="grid gap-1.5">
              <span className="font-display text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-muted">
                The sum of
              </span>
              <DigitCells value={amount} />
            </div>
            <span className="pb-1 text-sm text-muted">{amountNote}</span>
          </div>

          <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
            <fieldset className="grid gap-1.5" aria-label="Vote">
              <span className="font-display text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-muted">
                Memo: the vote cast
              </span>
              <span className="flex gap-3">
                {CHOICES.map((c) => {
                  const cast = vote === c.id;
                  const unpaid = c.id === "abstain" && !abstainPays;
                  return (
                    <span
                      key={c.id}
                      className={`inline-flex items-center gap-1.5 font-display text-[0.95rem] transition-[opacity,color] duration-300 ${
                        cast ? "font-semibold text-fg opacity-100" : "text-fg opacity-35"
                      }`}
                      title={unpaid ? "Abstain does not earn pay in this vault" : undefined}
                    >
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded-[4px] border ${
                          cast ? "border-fg bg-fg" : "border-line-strong"
                        }`}
                      >
                        {cast && (
                          <svg viewBox="0 0 12 12" className="h-3 w-3 text-bg" aria-hidden>
                            <path d="M2.5 6.5 L5 9 L9.5 3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
                          </svg>
                        )}
                      </span>
                      {c.label}
                    </span>
                  );
                })}
              </span>
            </fieldset>

            <div className="w-[min(100%,17rem)]">
              <svg viewBox="0 0 220 56" className="h-14 w-full text-fg" aria-hidden>
                <motion.path
                  d={S_PATH}
                  transform="translate(8 -4) scale(0.95)"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={3.2}
                  strokeLinecap="round"
                  initial={false}
                  animate={{ pathLength: signed ? 1 : 0, opacity: signed ? 1 : 0 }}
                  transition={{ duration: reduce ? 0 : 0.85, ease: [0.77, 0, 0.175, 1] }}
                />
                <motion.path
                  d="M70 40 C100 30 120 44 150 34 S200 36 214 30"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  initial={false}
                  animate={{ pathLength: signed ? 1 : 0, opacity: signed ? 1 : 0 }}
                  transition={{ duration: reduce ? 0 : 0.5, delay: reduce ? 0 : 0.7, ease: [0.23, 1, 0.32, 1] }}
                />
                <motion.circle
                  cx={208}
                  cy={46}
                  r={4}
                  fill="var(--accent)"
                  initial={false}
                  animate={{ opacity: signed ? 1 : 0, scale: signed ? 1 : 0.6 }}
                  style={{ transformOrigin: "208px 46px" }}
                  transition={{ type: "spring", duration: 0.4, bounce: 0.35, delay: reduce ? 0 : 1.1 }}
                />
              </svg>
              <div className="border-t border-line-strong pt-1 text-[0.7rem] text-muted">
                Signed by the vote itself
              </div>
            </div>
          </div>

          {micr && (
            <p className="mt-6 truncate font-mono text-[0.72rem] tracking-[0.08em] text-muted" aria-label="Chain references">
              {micr}
            </p>
          )}

          <AnimatePresence>
            {state === "void" && (
              <motion.span
                key="void"
                className="pointer-events-none absolute left-1/2 top-1/2 select-none whitespace-nowrap font-display text-[clamp(1.4rem,8.5cqw,3.6rem)] font-bold uppercase tracking-[0.06em] text-transparent [-webkit-text-stroke:2px_var(--void)]"
                style={{ translate: "-50% -50%", rotate: "-9deg" }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.75 }}
                exit={{ opacity: 0, filter: reduce ? "none" : "blur(6px)", scale: reduce ? 1 : 1.04 }}
                transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
              >
                Void until voted
              </motion.span>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {state === "cleared" && (
              <motion.span
                key={stamp}
                className={`pointer-events-none absolute right-5 top-[44%] select-none rounded-[8px] bg-cheque/70 sm:right-8 border-[3px] border-double px-3 py-1 font-display text-lg font-bold uppercase tracking-[0.18em] sm:text-xl ${stampTone === "void" ? "border-void text-void" : "border-accent text-accent"}`}
                style={{ rotate: "-12deg" }}
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.35 }}
                animate={{ opacity: 0.92, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={reduce ? { duration: 0.2 } : { type: "spring", duration: 0.35, bounce: 0.3, delay: stampDelay }}
              >
                {stamp}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
