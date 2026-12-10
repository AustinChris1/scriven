import type { BuiltTx } from "@meshsdk/core";
import { useCallback, useState } from "react";

import { errorMessage, provider } from "./chain";
import { type Cip30Api, useWallet } from "./wallet";

type Submitter = NonNullable<Parameters<BuiltTx["submit"]>[0]>["submitter"];

/** Submit through the user's own wallet, so sending never depends on the indexer. */
export function walletSubmitter(api: Cip30Api): Submitter {
  return { submitTx: (tx: string) => api.submitTx(tx) } as Submitter;
}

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

/** Submit through the wallet; if it reports an error, still accept the transaction once it is seen on chain. */
export async function submitOrFind(built: BuiltTx, api?: Cip30Api): Promise<void> {
  try {
    await built.submit(api ? { submitter: walletSubmitter(api) } : undefined);
  } catch (e) {
    try {
      await waitForTx(built.txHash, 120_000);
    } catch {
      throw e;
    }
  }
}

export type TxStep = "idle" | "building" | "signing" | "submitting" | "confirming" | "done" | "error";

export type TxRun = {
  step: TxStep;
  error: string | null;
  txHash: string | null;
  run(build: () => Promise<BuiltTx>): Promise<string | null>;
  reset(): void;
};

/** Build, sign and submit with the connected wallet, then wait for a block. */
export function useTx(): TxRun {
  const { wallet } = useWallet();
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
      await submitOrFind(built, wallet?.api);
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
  }, [wallet]);
  return { step, error, txHash, run, reset: () => (setStep("idle"), setError(null), setTxHash(null)) };
}
