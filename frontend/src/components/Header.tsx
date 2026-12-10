import { AnimatePresence, motion } from "framer-motion";
import { BookMarked, BookOpen, ChevronDown, Code, Home, LogOut, Menu, Moon, Stamp, Sun, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";

import { NETWORK, short } from "../lib/format";
import { useWallet } from "../lib/wallet";
import { Wordmark } from "./Mark";
import { Sheet } from "./Sheet";

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    const sync = () => setDark(document.documentElement.classList.contains("dark"));
    window.addEventListener("scriven-theme", sync);
    return () => window.removeEventListener("scriven-theme", sync);
  }, []);
  return (
    <button
      type="button"
      onClick={() => {
        const next = !document.documentElement.classList.contains("dark");
        document.documentElement.classList.toggle("dark", next);
        localStorage.setItem("theme", next ? "dark" : "light");
        window.dispatchEvent(new Event("scriven-theme"));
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
            <span className="font-mono text-xs sm:hidden">{short(wallet.address, 6, 4)}</span>
            <span className="hidden font-mono text-xs sm:inline">{short(wallet.address, 10, 5)}</span>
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
            className="absolute right-0 top-11 z-50 w-[min(18rem,calc(100vw-2rem))] rounded-[12px] border border-line-strong bg-cheque p-2 shadow-[0_16px_40px_-16px_rgb(15_27_45/0.4)]"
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

const LINKS = [
  { to: "/vaults", label: "Cheque book", icon: BookMarked },
  { to: "/launch", label: "Launch a vault", icon: Stamp },
  { to: "/docs", label: "Docs", icon: BookOpen },
];

function MobileMenu() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-label="Open menu"
        className="press grid h-9 w-9 place-items-center rounded-[10px] border border-line-strong text-fg hover:bg-fg/5 md:hidden"
      >
        <Menu className="h-[18px] w-[18px]" aria-hidden />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={<Wordmark size={22} />}>
        <nav aria-label="Main" className="grid gap-1 p-3">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-[10px] px-3 py-3 font-display text-[1.02rem] ${isActive ? "bg-accent/12 text-fg" : "text-muted hover:bg-fg/5 hover:text-fg"}`
            }
          >
            {({ isActive }) => (
              <>
                <Home className={`h-[18px] w-[18px] ${isActive ? "text-accent" : ""}`} aria-hidden /> Home
              </>
            )}
          </NavLink>
          {LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-[10px] px-3 py-3 font-display text-[1.02rem] ${isActive ? "bg-accent/12 text-fg" : "text-muted hover:bg-fg/5 hover:text-fg"}`
              }
            >
              {({ isActive }) => (
                <>
                  <l.icon className={`h-[18px] w-[18px] ${isActive ? "text-accent" : ""}`} aria-hidden />
                  {l.label}
                  {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="mx-3 grid gap-3 border-t border-line px-3 py-4 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted">Network</span>
            <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[0.68rem] uppercase tracking-[0.1em] text-muted">{NETWORK}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted">Theme</span>
            <ThemeToggle />
          </div>
          <a href="https://github.com/AustinChris1/scriven" target="_blank" rel="noreferrer" className="flex items-center justify-between text-muted hover:text-fg">
            Source code <Code className="h-4 w-4" aria-hidden />
          </a>
        </div>
      </Sheet>
    </>
  );
}

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:gap-4 sm:px-5">
        <Link to="/" aria-label="Scriven home" className="shrink-0">
          <Wordmark />
        </Link>
        <nav className="ml-4 hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} className={navLink}>
              {l.label}
            </NavLink>
          ))}
        </nav>
        <span className="ml-auto hidden rounded-full border border-line px-2 py-0.5 font-mono text-[0.68rem] uppercase tracking-[0.1em] text-muted md:inline">
          {NETWORK}
        </span>
        <div className="ml-auto flex items-center gap-2 md:ml-0 md:gap-4">
          <span className="hidden md:block">
            <ThemeToggle />
          </span>
          <ConnectButton />
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
