import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";

const DRAWER = [0.32, 0.72, 0, 1] as const;

/** A side drawer: slides in from its edge, traps Escape, locks page scroll, restores focus. */
export function Sheet({
  open,
  onClose,
  side = "right",
  title,
  children,
}: {
  open: boolean;
  onClose(): void;
  side?: "left" | "right";
  title: ReactNode;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    document.addEventListener("keydown", esc);
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("a,button")?.focus());
    return () => {
      html.style.overflow = prev;
      document.removeEventListener("keydown", esc);
      (opener.current as HTMLElement | null)?.focus?.();
    };
  }, [open]);

  const off = side === "right" ? "translateX(100%)" : "translateX(-100%)";
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true">
          <motion.div
            className="absolute inset-0 bg-[rgb(8_14_24/0.45)] backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.18 } }}
            transition={{ duration: 0.22 }}
            onClick={onClose}
          />
          <motion.div
            ref={panel}
            className={`absolute top-0 flex h-full w-[min(20rem,86vw)] flex-col border-line bg-bg shadow-[0_0_60px_-20px_rgb(8_14_24/0.6)] ${side === "right" ? "right-0 border-l" : "left-0 border-r"}`}
            initial={reduce ? { opacity: 0 } : { transform: off }}
            animate={reduce ? { opacity: 1 } : { transform: "translateX(0%)" }}
            exit={reduce ? { opacity: 0 } : { transform: off, transition: { duration: 0.22, ease: DRAWER } }}
            transition={{ duration: 0.34, ease: DRAWER }}
          >
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-4">
              <div className="min-w-0">{title}</div>
              <button
                type="button"
                onClick={onClose}
                className="press grid h-9 w-9 place-items-center rounded-[10px] text-muted hover:bg-fg/5 hover:text-fg"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
