import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

/** Printed amount boxes: one fixed cell per character; a changed digit rolls in. */
export function DigitCells({ value, size = "md" }: { value: string; size?: "sm" | "md" | "lg" }) {
  const reduce = useReducedMotion();
  const dims =
    size === "lg"
      ? "h-14 w-10 text-[2rem] sm:h-16 sm:w-11 sm:text-[2.35rem]"
      : size === "sm"
        ? "h-8 w-6 text-base"
        : "h-11 w-8 text-[1.5rem]";
  return (
    <span className="inline-flex items-stretch gap-1" aria-label={value}>
      {[...value].map((ch, i) => {
        const sep = ch === "." || ch === ",";
        return (
          <span
            key={i}
            aria-hidden
            className={
              sep
                ? "flex w-2 items-end justify-center pb-1 font-display text-fg"
                : `relative flex items-center justify-center overflow-hidden rounded-[5px] border border-line-strong bg-bg/60 font-display font-medium tnum text-fg ${dims}`
            }
          >
            {sep ? (
              ch
            ) : (
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={ch}
                  initial={reduce ? { opacity: 0 } : { transform: "translateY(70%)", opacity: 0, filter: "blur(3px)" }}
                  animate={{ transform: "translateY(0%)", opacity: 1, filter: "blur(0px)" }}
                  exit={reduce ? { opacity: 0 } : { transform: "translateY(-70%)", opacity: 0, filter: "blur(3px)" }}
                  transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
                >
                  {ch}
                </motion.span>
              </AnimatePresence>
            )}
          </span>
        );
      })}
    </span>
  );
}
