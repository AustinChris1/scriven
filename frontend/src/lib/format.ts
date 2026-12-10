export const NETWORK = ((import.meta.env.VITE_NETWORK as string | undefined) ?? "preprod") as
  | "preprod"
  | "preview"
  | "mainnet";
export const NETWORK_ID: 0 | 1 = NETWORK === "mainnet" ? 1 : 0;

export const ADA = 1_000_000;

export function ada(lovelace: number | bigint, digits = 2): string {
  const n = Number(lovelace) / ADA;
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, 6) });
}

export function short(hex: string, head = 6, tail = 4): string {
  return hex.length <= head + tail + 1 ? hex : `${hex.slice(0, head)}…${hex.slice(-tail)}`;
}

const explorerBase = NETWORK === "mainnet" ? "https://cardanoscan.io" : `https://${NETWORK}.cardanoscan.io`;

export const explorer = {
  tx: (hash: string) => `${explorerBase}/transaction/${hash}`,
  address: (addr: string) => `${explorerBase}/address/${addr}`,
  govAction: (txHash: string, index: number) =>
    `${explorerBase}/govAction/${txHash}${index.toString(16).padStart(2, "0")}`,
};

/** Human message from a Mesh, wallet or Blockfrost error. */
export function errorMessage(e: unknown): string {
  if (!e) return "Something went wrong.";
  const err = e as { info?: string; message?: string; code?: number | string; data?: { message?: string; error?: string } };
  if (typeof err.info === "string") return err.info;
  if (err.data?.message || err.data?.error) return String(err.data.message ?? err.data.error);
  const m = typeof e === "string" ? e : (err.message ?? "");
  if (/Missing project token|BLOCKFROST_PROJECT_ID/.test(m)) return "Blockfrost is not configured for this deployment yet.";
  if (/"status(_code)?"\s*:\s*429|\b429\b.*Too Many/i.test(m)) return "The chain indexer is busy. Try again in a moment.";
  if (/"status(_code)?"\s*:\s*50[234]/.test(m)) return "The chain indexer did not answer. Try again.";
  if (m.trimStart().startsWith("{")) {
    try {
      const j = JSON.parse(m) as { message?: string; error?: string; data?: { message?: string; error?: string } };
      const inner = j.data?.message ?? j.data?.error ?? j.message ?? j.error;
      if (inner) return String(inner);
    } catch {
      // not JSON after all
    }
  }
  if (err.code === 2 || /declined|refused|cancel/i.test(err.message ?? "")) return "The wallet declined to sign.";
  return err.message ?? String(e);
}
