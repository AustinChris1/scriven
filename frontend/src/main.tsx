import "./index.css";

import { lazy, StrictMode, Suspense, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Outlet, Route, Routes, useLocation } from "react-router-dom";

import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { WalletProvider } from "./lib/wallet";
import { Landing } from "./routes/Landing";

const Vaults = lazy(() => import("./routes/Vaults").then((m) => ({ default: m.Vaults })));
const Vault = lazy(() => import("./routes/Vault").then((m) => ({ default: m.Vault })));
const Docs = lazy(() => import("./routes/Docs").then((m) => ({ default: m.Docs })));
const Launch = lazy(() => import("./routes/Launch").then((m) => ({ default: m.Launch })));

function Shell() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <>
      <Header />
      <main className="min-h-[70dvh]">
        <Suspense fallback={<div className="mx-auto max-w-6xl px-5 py-16"><div className="h-64 animate-pulse rounded-[14px] border border-line bg-cheque/60" /></div>}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WalletProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<Landing />} />
            <Route path="vaults" element={<Vaults />} />
            <Route path="vault/:id" element={<Vault />} />
            <Route path="launch" element={<Launch />} />
            <Route path="docs" element={<Docs />} />
            <Route path="*" element={<Vaults />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </WalletProvider>
  </StrictMode>,
);
