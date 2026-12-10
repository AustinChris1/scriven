import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, LogOut, Moon, Sun, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";

import { NETWORK, short } from "../lib/format";
import { useWallet } from "../lib/wallet";
import { Wordmark } from "./Mark";

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  return (
    <button
      type="button"
      onClick={() => {
        const next = !dark;
        setDark(next);
        localStorage.setItem("theme", next ? "dark" : "light");
      }}
      className="press flex h-9 w-9 items-center justify-center rounded-[10px] text-muted hover:bg-fg/5 hover:text-fg"
      aria-label={dark ? "Use light theme" : "Use dark theme"}
    >
      {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
    </button>
  );
}

export function ConnectButton() {
  const { available, wallet, connecting, error, connect, disconnect } = useWallet();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="press inline-flex h-9 items-center gap-2 rounded-[10px] border border-line-strong px-3 font-display text-sm font-medium hover:bg-fg/5"
      >
        {wallet ? (
          <>
            <img src={wallet.icon} alt="" className="h-4 w-4" />
            <span className="font-mono text-xs">{short(wallet.address, 10, 5)}</span>
          </>
        ) : (
          <>
            <Wallet className="h-4 w-4" aria-hidden />
            {connecting ? "Connecting" : "Connect"}
          </>
        )}
        <ChevronDown className="h-3.5 w-3.5 text-muted" aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, transform: "scale(0.97) translateY(-4px)" }}
            animate={{ opacity: 1, transform: "scale(1) translateY(0px)" }}
            exit={{ opacity: 0, transform: "scale(0.98)", transition: { duration: 0.1 } }}
            transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
            style={{ transformOrigin: "top right" }}
            className="absolute right-0 top-11 z-50 w-72 rounded-[12px] border border-line-strong bg-cheque p-2 shadow-[0_16px_40px_-16px_rgb(15_27_45/0.4)]"
          >
            {wallet ? (
              <div className="grid gap-2 p-2 text-sm">
                <div>
                  <p className="text-xs text-muted">Address</p>
                  <p className="break-all font-mono text-xs">{wallet.address}</p>
                </div>
                <div>
                  <p className="text-xs text-muted">DRep key</p>
                  <p className="break-all font-mono text-xs">
                    {wallet.drep ? wallet.drep.id : "Not shared (wallet lacks CIP-95)"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => (disconnect(), setOpen(false))}
                  className="press mt-1 inline-flex items-center gap-2 rounded-[8px] px-2 py-1.5 text-muted hover:bg-fg/5 hover:text-fg"
                >
                  <LogOut className="h-4 w-4" aria-hidden /> Disconnect
                </button>
              </div>
            ) : available.length === 0 ? (
              <p className="p-3 text-sm text-muted">
                No Cardano wallet found. Install Eternl or Lace, set it to {NETWORK}, and reload.
              </p>
            ) : (
              <ul className="grid">
                {available.map((w) => (
                  <li key={w.key}>
                    <button
                      type="button"
                      disabled={!!connecting}
                      onClick={async () => {
                        await connect(w.key);
                        setOpen(false);
                      }}
                      className="press flex w-full items-center gap-3 rounded-[8px] px-2.5 py-2 text-left text-sm hover:bg-fg/5"
                    >
                      <img src={w.icon} alt="" className="h-5 w-5" />
                      <span className="flex-1 font-display font-medium">{w.name}</span>
                      {w.cip95 && <span className="text-[0.68rem] text-muted">DRep ready</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {error && <p className="px-3 pb-2 text-xs text-void">{error}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const navLink = ({ isActive }: { isActive: boolean }) =>
  `rounded-[8px] px-2.5 py-1.5 font-display text-[0.92rem] transition-colors duration-150 ${
    isActive ? "text-fg" : "text-muted hover:text-fg"
  }`;

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-5">
        <Link to="/" aria-label="Scriven home">
          <Wordmark />
        </Link>
        <nav className="ml-4 hidden items-center gap-1 sm:flex">
          <NavLink to="/vaults" className={navLink}>
            Cheque book
          </NavLink>
          <NavLink to="/launch" className={navLink}>
            Launch a vault
          </NavLink>
          <NavLink to="/docs" className={navLink}>
            Docs
          </NavLink>
        </nav>
        <span className="ml-auto hidden rounded-full border border-line px-2 py-0.5 font-mono text-[0.68rem] uppercase tracking-[0.1em] text-muted md:inline">
          {NETWORK}
        </span>
        <ThemeToggle />
        <ConnectButton />
      </div>
      <nav className="flex gap-1 border-t border-line px-3 py-1.5 sm:hidden">
        <NavLink to="/vaults" className={navLink}>
          Cheque book
        </NavLink>
        <NavLink to="/launch" className={navLink}>
          Launch
        </NavLink>
        <NavLink to="/docs" className={navLink}>
          Docs
        </NavLink>
      </nav>
    </header>
  );
}
