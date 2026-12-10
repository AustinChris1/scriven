import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { NETWORK_ID } from "./format";

/** The CIP-30 API with the CIP-95 extension the DRep flows need. */
export type Cip30Api = {
  getNetworkId(): Promise<number>;
  getChangeAddress(): Promise<string>;
  getUtxos(): Promise<string[] | undefined>;
  signTx(tx: string, partial?: boolean): Promise<string>;
  submitTx(tx: string): Promise<string>;
  cip95?: { getPubDRepKey(): Promise<string> };
};

type Injected = {
  name: string;
  icon: string;
  apiVersion?: string;
  enable(opts?: { extensions: { cip: number }[] }): Promise<Cip30Api>;
  isEnabled(): Promise<boolean>;
  supportedExtensions?: { cip: number }[];
};

export type WalletInfo = { key: string; name: string; icon: string; cip95: boolean };

export type Connected = WalletInfo & {
  api: Cip30Api;
  address: string;
  networkId: number;
  drep: { keyHash: string; id: string } | null;
};

type WalletState = {
  available: WalletInfo[];
  wallet: Connected | null;
  connecting: string | null;
  error: string | null;
  connect(key: string): Promise<void>;
  disconnect(): void;
};

const Ctx = createContext<WalletState | null>(null);
const STORAGE = "scriven.wallet";

function injected(): Record<string, Injected> {
  const c = (window as unknown as { cardano?: Record<string, Injected> }).cardano ?? {};
  const out: Record<string, Injected> = {};
  for (const [key, w] of Object.entries(c)) {
    if (w && typeof w === "object" && typeof w.enable === "function" && w.name && w.icon) out[key] = w;
  }
  return out;
}

function listWallets(): WalletInfo[] {
  return Object.entries(injected()).map(([key, w]) => ({
    key,
    name: w.name,
    icon: w.icon,
    cip95: (w.supportedExtensions ?? []).some((e) => e.cip === 95),
  }));
}

// Mesh is large; load it only once someone connects.
const mesh = () => import("@meshsdk/core").then((m) => m.core);

async function toBech32(hex: string): Promise<string> {
  const core = await mesh();
  return core.Address.fromBytes(hex as Parameters<typeof core.Address.fromBytes>[0]).toBech32();
}

async function readDrep(api: Cip30Api): Promise<Connected["drep"]> {
  if (!api.cip95) return null;
  try {
    const pub = await api.cip95.getPubDRepKey();
    const core = await mesh();
    const key = core.Ed25519PublicKey.fromHex(pub as Parameters<typeof core.Ed25519PublicKey.fromHex>[0]);
    const keyHash = key.hash().hex();
    const { drepId } = await import("@scriven");
    return { keyHash, id: drepId(keyHash) };
  } catch {
    return null;
  }
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [available, setAvailable] = useState<WalletInfo[]>([]);
  const [wallet, setWallet] = useState<Connected | null>(null);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Extensions inject window.cardano a moment after load.
  useEffect(() => {
    const read = () => setAvailable(listWallets());
    read();
    const t = [setTimeout(read, 300), setTimeout(read, 1200)];
    return () => t.forEach(clearTimeout);
  }, []);

  const connect = useCallback(async (key: string) => {
    const w = injected()[key];
    if (!w) return;
    setConnecting(key);
    setError(null);
    try {
      const api = await w.enable({ extensions: [{ cip: 95 }] });
      const networkId = await api.getNetworkId();
      if (networkId !== NETWORK_ID) {
        throw new Error(`Switch ${w.name} to ${NETWORK_ID === 1 ? "mainnet" : "a test network (preprod)"} and connect again.`);
      }
      const address = await toBech32(await api.getChangeAddress());
      const drep = await readDrep(api);
      setWallet({
        key,
        name: w.name,
        icon: w.icon,
        cip95: !!api.cip95,
        api,
        address,
        networkId,
        drep,
      });
      localStorage.setItem(STORAGE, key);
    } catch (e) {
      setError((e as { info?: string; message?: string }).info ?? (e as Error).message ?? "Could not connect.");
    } finally {
      setConnecting(null);
    }
  }, []);

  const disconnect = useCallback(() => {
    setWallet(null);
    localStorage.removeItem(STORAGE);
  }, []);

  // CIP-30 has no account-change event, so re-read the address when the tab regains focus.
  useEffect(() => {
    if (!wallet) return;
    let live = true;
    const check = async () => {
      try {
        const address = await toBech32(await wallet.api.getChangeAddress());
        if (!live || address === wallet.address) return;
        const drep = await readDrep(wallet.api);
        if (live) setWallet({ ...wallet, address, drep });
      } catch {
        if (live) setWallet(null);
      }
    };
    const onVisible = () => document.visibilityState === "visible" && void check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", onVisible);
    const t = setInterval(check, 5000);
    return () => {
      live = false;
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(t);
    };
  }, [wallet]);

  // Reconnect silently to a wallet the user already approved.
  useEffect(() => {
    const key = localStorage.getItem(STORAGE);
    if (!key || wallet) return;
    const t = setTimeout(async () => {
      const w = injected()[key];
      if (w && (await w.isEnabled().catch(() => false))) void connect(key);
    }, 400);
    return () => clearTimeout(t);
  }, [connect, wallet]);

  const value = useMemo(
    () => ({ available, wallet, connecting, error, connect, disconnect }),
    [available, wallet, connecting, error, connect, disconnect],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet(): WalletState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWallet outside WalletProvider");
  return v;
}
