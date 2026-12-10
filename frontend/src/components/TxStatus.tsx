import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, ArrowUpRight, Check, Loader2 } from "lucide-react";

import { explorer } from "../lib/format";
import type { TxRun } from "../lib/tx";

const LABEL: Record<string, string> = {
  building: "Building the transaction",
  signing: "Sign in your wallet",
  submitting: "Submitting",
  confirming: "Waiting for a block",
  done: "Confirmed on chain",
};

export function TxStatus({ tx }: { tx: TxRun }) {
  const busy = ["building", "signing", "submitting", "confirming"].includes(tx.step);
  return (
    <AnimatePresence mode="wait" initial={false}>
      {tx.step !== "idle" && (
        <motion.div
          key={tx.step}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, transform: "translateY(4px)" }}
          animate={{ opacity: 1, transform: "translateY(0px)" }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
          className={`flex items-start gap-2 rounded-[10px] border px-3 py-2.5 text-sm ${
            tx.step === "error" ? "border-void/50 text-void" : "border-line text-fg"
          }`}
        >
          {busy && <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-accent" aria-hidden />}
          {tx.step === "done" && <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />}
          {tx.step === "error" && <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
          <span className="min-w-0 flex-1">
            <span className="block">{tx.step === "error" ? tx.error : LABEL[tx.step]}</span>
            {tx.txHash && (
              <a
                href={explorer.tx(tx.txHash)}
                target="_blank"
                rel="noreferrer"
                className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs text-muted underline hover:text-fg"
              >
                {tx.txHash.slice(0, 16)}… <ArrowUpRight className="h-3 w-3" aria-hidden />
              </a>
            )}
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
