import type { BuiltTx } from "@meshsdk/core";
import { useCallback, useState } from "react";

import { errorMessage, provider } from "./chain";

/** Poll the indexer until the transaction is in a block. */
export async function waitForTx(hash: string, timeoutMs = 300_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await provider.get(`txs/${hash}`);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
  throw new Error("The transaction was submitted but not seen on chain within 5 minutes.");
}

export type TxStep = "idle" | "building" | "signing" | "submitting" | "confirming" | "done" | "error";

export type TxRun = {
  step: TxStep;
  error: string | null;
  txHash: string | null;
  run(build: () => Promise<BuiltTx>): Promise<string | null>;
  reset(): void;
};

/** Build, sign with the connected wallet, submit through the proxy and wait for a block. */
export function useTx(): TxRun {
  const [step, setStep] = useState<TxStep>("idle");
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const run = useCallback(async (build: () => Promise<BuiltTx>) => {
    setError(null);
    setTxHash(null);
    try {
      setStep("building");
      const built = await build();
      setStep("signing");
      await built.sign();
      setStep("submitting");
      await built.submit();
      setTxHash(built.txHash);
      setStep("confirming");
      await waitForTx(built.txHash);
      setStep("done");
      return built.txHash;
    } catch (e) {
      console.error(e);
      setError(errorMessage(e));
      setStep("error");
      return null;
    }
  }, []);
  return { step, error, txHash, run, reset: () => (setStep("idle"), setError(null), setTxHash(null)) };
}
