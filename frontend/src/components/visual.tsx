import { animate, motion, useInView, useReducedMotion } from "framer-motion";
import { Coins, Hourglass, Lock, type LucideIcon, Vote } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import type { Phase } from "../lib/vaults";

const EASE = [0.23, 1, 0.32, 1] as const;

/** Rises into view once, on scroll. */
export function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(14px)" }}
      whileInView={{ opacity: 1, transform: "translateY(0px)" }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5, delay, ease: EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** Children stagger in on scroll; wrap each child in <Item>. */
export function Stagger({ children, className = "", as = "div" }: { children: ReactNode; className?: string; as?: "div" | "ul" | "ol" }) {
  const C = motion[as];
  return (
    <C
      initial="hidden"
      whileInView="shown"
      viewport={{ once: true, margin: "-40px" }}
      transition={{ staggerChildren: 0.06 }}
      className={className}
    >
      {children}
    </C>
  );
}

export function Item({ children, className = "", as = "div" }: { children: ReactNode; className?: string; as?: "div" | "li" }) {
  const reduce = useReducedMotion();
  const C = motion[as];
  return (
    <C
      variants={{
        hidden: reduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(10px)" },
        shown: { opacity: 1, transform: "translateY(0px)", transition: { duration: 0.4, ease: EASE } },
      }}
      className={className}
    >
      {children}
    </C>
  );
}

/** A number that counts up when it scrolls into view. */
export function CountUp({ value, format = (n) => String(Math.round(n)), className = "" }: { value: number; format?: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  useEffect(() => {
    if (!seen || reduce) return setShown(value);
    const c = animate(0, value, { duration: 0.9, ease: EASE, onUpdate: setShown });
    return () => c.stop();
  }, [seen, value, reduce]);
  return (
    <span ref={ref} className={`tnum ${className}`}>
      {format(shown)}
    </span>
  );
}

/** A horizontal share bar that grows from the left when seen. */
export function Bar({ share, tone = "accent", className = "" }: { share: number; tone?: "accent" | "fg" | "void" | "muted"; className?: string }) {
  const bg = { accent: "bg-accent", fg: "bg-fg", void: "bg-void", muted: "bg-line-strong" }[tone];
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-line ${className}`}>
      <motion.div
        className={`h-full origin-left rounded-full ${bg}`}
        initial={{ transform: "scaleX(0)" }}
        whileInView={{ transform: `scaleX(${Math.max(0, Math.min(1, share))})` }}
        viewport={{ once: true }}
        transition={{ duration: 0.7, ease: EASE }}
      />
    </div>
  );
}

/** Icon plus a few words. */
export function Chip({ icon: Icon, children, tone = "muted" }: { icon: LucideIcon; children: ReactNode; tone?: "muted" | "accent" | "void" }) {
  const c = tone === "accent" ? "border-accent/45 text-fg" : tone === "void" ? "border-void/45 text-void" : "border-line text-muted";
  const i = tone === "accent" ? "text-accent" : tone === "void" ? "text-void" : "text-muted";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.8rem] ${c}`}>
      <Icon className={`h-3.5 w-3.5 shrink-0 ${i}`} aria-hidden />
      {children}
    </span>
  );
}

/** Big icon tile: a number or word over a short label. */
export function Stat({ icon: Icon, value, label }: { icon: LucideIcon; value: ReactNode; label: string }) {
  return (
    <div className="grid gap-2 rounded-[12px] border border-line bg-cheque/60 p-4">
      <Icon className="h-5 w-5 text-accent" aria-hidden />
      <p className="font-display text-[1.7rem] font-semibold leading-none tracking-[-0.02em]">{value}</p>
      <p className="text-[0.8rem] text-muted">{label}</p>
    </div>
  );
}

export const PHASE_ICON: Record<Phase, LucideIcon> = { funding: Coins, paying: Vote, ended: Hourglass, closed: Lock };

const short = (ms: number) => new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** Fund, pay and close as one bar, with a marker for now. */
export function TermTimeline({ start, end, now, phase }: { start: number; end: number; now: number; phase: Phase }) {
  const segs: { p: Phase; label: string; at: string }[] = [
    { p: "funding", label: "Fund", at: `until ${short(start)}` },
    { p: "paying", label: "Vote and claim", at: `until ${short(end)}` },
    { p: "ended", label: "Close", at: `from ${short(end)}` },
  ];
  const order: Phase[] = ["funding", "paying", "ended", "closed"];
  const at = order.indexOf(phase);
  return (
    <div className="grid grid-cols-3 gap-1.5" aria-label="Vault term">
      {segs.map((s, n) => {
        const Icon = PHASE_ICON[s.p];
        const done = at > n;
        const live = at === n;
        const fill = done ? 1 : !live ? 0 : n === 1 ? Math.min(1, Math.max(0.04, (now - start) / (end - start))) : 1;
        return (
          <div key={s.p} className="grid gap-1.5" title={s.at}>
            <div className="h-1.5 overflow-hidden rounded-full bg-line">
              <motion.div
                className={`h-full origin-left rounded-full ${live ? "bg-accent" : "bg-fg/45"}`}
                initial={{ transform: "scaleX(0)" }}
                animate={{ transform: `scaleX(${fill})` }}
                transition={{ duration: 0.8, delay: n * 0.12, ease: EASE }}
              />
            </div>
            <p className={`flex items-center gap-1.5 text-[0.8rem] ${live ? "text-fg" : "text-muted"}`}>
              <Icon className={`h-3.5 w-3.5 shrink-0 ${live ? "text-accent" : ""}`} aria-hidden />
              <span className="font-display font-medium">{s.label}</span>
              <span className="hidden truncate text-[0.72rem] text-muted sm:inline">{s.at}</span>
            </p>
          </div>
        );
      })}
    </div>
  );
}

