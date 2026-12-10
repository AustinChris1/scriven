import { motion, useReducedMotion } from "framer-motion";

export const S_PATH = "M45 17 C42 9 21 9 21 20 C21 31 44 30 44 43 C44 55 23 56 19 46";

/** The Signature S: one unbroken stroke ending in a seal. Signed once, paid once. */
export function Mark({
  size = 28,
  draw = false,
  delay = 0,
  className = "",
  title = "Scriven",
}: {
  size?: number;
  draw?: boolean;
  delay?: number;
  className?: string;
  title?: string;
}) {
  const reduce = useReducedMotion();
  const animate = draw && !reduce;
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} role="img" aria-label={title}>
      <motion.path
        d={S_PATH}
        fill="none"
        stroke="currentColor"
        strokeWidth={6}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={animate ? { pathLength: 0 } : false}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.9, delay, ease: [0.77, 0, 0.175, 1] }}
      />
      <motion.circle
        cx={47}
        cy={51}
        r={4.8}
        fill="var(--accent)"
        initial={animate ? { opacity: 0, scale: 0.6 } : false}
        animate={{ opacity: 1, scale: 1 }}
        style={{ transformOrigin: "47px 51px" }}
        transition={{ type: "spring", duration: 0.4, bounce: 0.35, delay: delay + 0.85 }}
      />
    </svg>
  );
}

export function Wordmark({ size = 26 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2 text-fg">
      <Mark size={size} />
      <span className="font-display text-[1.15rem] font-semibold tracking-[-0.02em]">Scriven</span>
    </span>
  );
}
