import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Building2,
  CalendarClock,
  ChevronDown,
  Coins,
  Compass,
  Droplets,
  ExternalLink,
  Eye,
  FileCode2,
  GraduationCap,
  HandCoins,
  HeartHandshake,
  HelpCircle,
  Hourglass,
  Landmark,
  Languages,
  Lightbulb,
  ListChecks,
  Lock,
  type LucideIcon,
  Megaphone,
  Newspaper,
  PanelLeftOpen,
  Percent,
  PiggyBank,
  Receipt,
  Repeat1,
  Rocket,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stamp,
  Undo2,
  UserCheck,
  Users,
  Vote,
  Wallet,
  Wrench,
} from "lucide-react";
import { motion } from "framer-motion";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { Mark } from "../components/Mark";
import { Sheet } from "../components/Sheet";
import { Item, Reveal, Stagger } from "../components/visual";

const REPO = "https://github.com/AustinChris1/scriven";

const SECTIONS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "overview", label: "Overview", icon: Compass },
  { id: "how", label: "How it works", icon: Sparkles },
  { id: "roles", label: "Who does what", icon: Users },
  { id: "start", label: "Getting started", icon: Rocket },
  { id: "launch", label: "Launch a vault", icon: Stamp },
  { id: "fund", label: "Fund a vault", icon: Coins },
  { id: "claim", label: "Vote and claim", icon: Vote },
  { id: "close", label: "Close and refunds", icon: Undo2 },
  { id: "verify", label: "Verify a vault", icon: ShieldCheck },
  { id: "use-cases", label: "Use cases", icon: Lightbulb },
  { id: "costs", label: "Costs and fees", icon: Receipt },
  { id: "safety", label: "Safety", icon: Lock },
  { id: "faq", label: "FAQ", icon: HelpCircle },
  { id: "glossary", label: "Glossary", icon: BookOpen },
  { id: "developers", label: "For developers", icon: FileCode2 },
];

function Section({ id, title, icon: Icon, lead, children }: { id: string; title: string; icon: LucideIcon; lead?: string; children?: ReactNode }) {
  const i = SECTIONS.findIndex((x) => x.id === id);
  const next = SECTIONS[i + 1];
  return (
    <section id={id} data-doc className="scroll-mt-32 border-t border-line py-12 first:border-t-0 first:pt-0 lg:scroll-mt-24">
      <Reveal>
        <h2 className="flex items-center gap-3 font-display text-[clamp(1.5rem,2.6vw,2rem)] font-semibold tracking-[-0.025em]">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-accent/12">
            <Icon className="h-[18px] w-[18px] text-accent" aria-hidden />
          </span>
          {title}
        </h2>
        {lead && <p className="mt-3 max-w-[62ch] text-[1.02rem] leading-relaxed text-muted">{lead}</p>}
      </Reveal>
      <div className="mt-6">{children}</div>
      {next && (
        <a
          href={`#${next.id}`}
          onClick={(e) => (e.preventDefault(), goTo(next.id))}
          className="press group mt-8 flex items-center justify-end gap-2 text-sm text-muted hover:text-fg"
        >
          <span>Next</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 font-display text-fg transition-colors duration-150 group-hover:border-accent">
            <next.icon className="h-3.5 w-3.5 text-accent" aria-hidden />
            {next.label}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </span>
        </a>
      )}
    </section>
  );
}

const GROUPS: { title: string; ids: string[] }[] = [
  { title: "Basics", ids: ["overview", "how", "roles"] },
  { title: "Guides", ids: ["start", "launch", "fund", "claim", "close", "verify"] },
  { title: "Learn more", ids: ["use-cases", "costs", "safety", "faq", "glossary", "developers"] },
];

/** Scroll to a section, smoothly unless the reader prefers less motion. */
function goTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
  history.replaceState(null, "", `#${id}`);
}

/** The section under the reading line, and how far through the page the reader is. */
function useReading() {
  const [state, setState] = useState({ active: SECTIONS[0]!.id, progress: 0 });
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const line = window.innerWidth >= 1024 ? 120 : 150;
      let active = SECTIONS[0]!.id;
      for (const s of SECTIONS) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= line) active = s.id;
      }
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      if (max > 0 && window.scrollY >= max - 2) active = SECTIONS[SECTIONS.length - 1]!.id;
      setState((p) => (p.active === active && Math.abs(p.progress - progress) < 0.002 ? p : { active, progress }));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return state;
}

function DocsMenu({ active, onPick, layout }: { active: string; onPick(id: string): void; layout: string }) {
  return (
    <div className="grid gap-5">
      {GROUPS.map((g) => (
        <div key={g.title}>
          <p className="mb-1.5 px-3 font-display text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-muted">{g.title}</p>
          <ul className="relative grid border-l border-line">
            {g.ids.map((id) => {
              const s = SECTIONS.find((x) => x.id === id)!;
              const on = active === id;
              return (
                <li key={id} className="relative">
                  {on && (
                    <motion.span
                      layoutId={layout}
                      className="absolute -left-px top-1 bottom-1 w-[2px] rounded-full bg-accent"
                      transition={{ type: "spring", duration: 0.35, bounce: 0.15 }}
                    />
                  )}
                  <a
                    href={`#${id}`}
                    aria-current={on ? "location" : undefined}
                    onClick={(e) => (e.preventDefault(), onPick(id))}
                    className={`flex items-center gap-2.5 rounded-r-[8px] py-2 pl-3 pr-2 text-[0.92rem] transition-colors duration-150 ${on ? "bg-accent/10 font-medium text-fg" : "text-muted hover:bg-fg/4 hover:text-fg"}`}
                  >
                    <s.icon className={`h-4 w-4 shrink-0 ${on ? "text-accent" : ""}`} aria-hidden />
                    {s.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Progress({ value }: { value: number }) {
  return (
    <div className="h-1 overflow-hidden rounded-full bg-line">
      <div className="h-full origin-left rounded-full bg-accent" style={{ transform: `scaleX(${value})` }} />
    </div>
  );
}

function Steps({ steps }: { steps: { t: string; d: ReactNode }[] }) {
  return (
    <Stagger as="ol" className="grid gap-2.5">
      {steps.map((s, n) => (
        <Item as="li" key={s.t} className="flex gap-3.5 rounded-[12px] border border-line bg-cheque/50 p-4">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent font-display text-sm font-semibold text-accent-fg tnum">{n + 1}</span>
          <div className="min-w-0">
            <p className="font-display font-medium">{s.t}</p>
            <p className="mt-0.5 text-[0.95rem] leading-relaxed text-muted">{s.d}</p>
          </div>
        </Item>
      ))}
    </Stagger>
  );
}

function Cards({ items, cols = "sm:grid-cols-2" }: { items: { icon: LucideIcon; t: string; d: ReactNode }[]; cols?: string }) {
  return (
    <Stagger className={`grid gap-3 ${cols}`}>
      {items.map((c) => (
        <Item key={c.t} className="grid content-start gap-2 rounded-[12px] border border-line p-4">
          <c.icon className="h-5 w-5 text-accent" aria-hidden />
          <p className="font-display font-semibold">{c.t}</p>
          <p className="text-[0.93rem] leading-relaxed text-muted">{c.d}</p>
        </Item>
      ))}
    </Stagger>
  );
}

function Tip({ children, tone = "accent" }: { children: ReactNode; tone?: "accent" | "warn" }) {
  const Icon = tone === "warn" ? ShieldAlert : Lightbulb;
  return (
    <div className={`mt-4 flex items-start gap-2.5 rounded-[10px] border px-4 py-3 text-[0.93rem] ${tone === "warn" ? "border-void/40" : "border-accent/40"}`}>
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone === "warn" ? "text-void" : "text-accent"}`} aria-hidden />
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}

function Flow() {
  const nodes = [
    { icon: Users, t: "Funders", d: "put ADA in" },
    { icon: Lock, t: "Vault", d: "holds it on chain" },
    { icon: Vote, t: "DRep votes", d: "vote and pay, one transaction" },
    { icon: Wallet, t: "DRep is paid", d: "once per action" },
    { icon: Undo2, t: "Leftovers", d: "back to funders" },
  ];
  return (
    <Stagger className="grid gap-2 sm:grid-cols-5">
      {nodes.map((n, i) => (
        <Item key={n.t} className="relative grid justify-items-center gap-1.5 rounded-[12px] border border-line bg-cheque/60 px-3 py-4 text-center">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-accent/12">
            <n.icon className="h-5 w-5 text-accent" aria-hidden />
          </span>
          <p className="font-display text-sm font-semibold">{n.t}</p>
          <p className="text-xs text-muted">{n.d}</p>
          {i < nodes.length - 1 && (
            <ArrowRight className="absolute -right-[13px] top-1/2 z-10 hidden h-4 w-4 -translate-y-1/2 text-accent sm:block" aria-hidden />
          )}
        </Item>
      ))}
    </Stagger>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <Reveal className="overflow-x-auto rounded-[12px] border border-line">
      <table className="w-full min-w-[34rem] border-collapse text-left text-[0.92rem]">
        <thead>
          <tr className="bg-bg2/70">
            {head.map((h) => (
              <th key={h} className="px-4 py-2.5 font-display text-[0.78rem] font-semibold uppercase tracking-[0.1em] text-muted">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line align-top">
              {r.map((c, j) => (
                <td key={j} className={`px-4 py-3 ${j === 0 ? "font-medium" : "text-muted"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Reveal>
  );
}

function Faq({ items }: { items: { q: string; a: ReactNode }[] }) {
  return (
    <div className="grid gap-2">
      {items.map((f) => (
        <details key={f.q} className="group rounded-[12px] border border-line px-4 py-3 open:bg-cheque/50">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-display font-medium [&::-webkit-details-marker]:hidden">
            {f.q}
            <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" aria-hidden />
          </summary>
          <div className="mt-2 text-[0.95rem] leading-relaxed text-muted">{f.a}</div>
        </details>
      ))}
    </div>
  );
}

const USE_CASES: { icon: LucideIcon; t: string; d: string }[] = [
  { icon: HeartHandshake, t: "Delegators back their DRep", d: "People who delegate to a DRep chip in together. The DRep earns only when they actually vote, and unearned ADA goes back to them." },
  { icon: Landmark, t: "Treasury participation budgets", d: "A treasury-funded program pays many DReps for turning up, with every payout tied to a real vote anyone can check." },
  { icon: Building2, t: "Foundations and ecosystem funds", d: "A foundation runs a DRep participation grant without trusting anyone to report attendance. The chain is the report." },
  { icon: Megaphone, t: "Critical-vote campaigns", d: "Before a big treasury decision, a community funds a short vault so silent DReps show up during that window only." },
  { icon: GraduationCap, t: "Onboarding new DReps", d: "Sponsor a new DRep's first months: a small, capped amount per vote while they build a track record." },
  { icon: UserCheck, t: "A DRep's transparent salary", d: "A DRep publishes their own vault so delegators can see exactly how much they earn and for which votes." },
  { icon: Users, t: "Communities and DAOs", d: "A language group, city or DAO pools ADA for the DRep who represents it, with pro-rata refunds if they go quiet." },
  { icon: PiggyBank, t: "Stake pool operators", d: "A pool sets aside part of its rewards for the DRep its delegators chose, paid only for participation." },
  { icon: Newspaper, t: "Accountability and research", d: "Journalists and analysts read paid actions straight from the chain to see which DReps are doing the work." },
  { icon: Languages, t: "Teaching governance", d: "Workshops and classes run real votes on a test network, with a vault that pays students per vote in test ADA." },
];

const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: "Is this vote buying?",
    a: "No. Yes and No pay exactly the same, so nobody can pay for a particular outcome. Scriven pays for showing up. Abstain pays only if the vault's DRep turned it on at launch.",
  },
  {
    q: "Can the DRep take the money without voting?",
    a: "No. The vault's script refuses any payout unless the same transaction contains that DRep's own vote. The website is not what stops it; the Cardano ledger does.",
  },
  {
    q: "Can the DRep vote twice on the same action and get paid twice?",
    a: "No. Cardano allows changing a vote, but the vault remembers every action it has paid for until that action can no longer be voted on. A second claim is rejected.",
  },
  {
    q: "What if the DRep never votes?",
    a: "Then nothing is paid. After the term ends anyone can close the vault and every funder gets their share back.",
  },
  {
    q: "Can I take my deposit out early?",
    a: "No. Deposits stay in the vault until the term ends, so every funder is treated the same. Choose vaults with a term length you are comfortable with.",
  },
  {
    q: "Can the rules change after I fund?",
    a: "No. Pay per vote, caps, dates and the fee are built into the vault's scripts at launch. Nobody, including the DRep, can change them.",
  },
  {
    q: "What if nobody closes the vault?",
    a: "Your share stays safe in the vault. Any wallet can close it after the term, and whoever closes it keeps the vault's script deposits (about 8 to 10 ADA) as a reward, so someone always has a reason to.",
  },
  {
    q: "What if this website disappears?",
    a: "The vaults live on Cardano, not on this site. The code is open source and every vault's public record is stored on chain, so anyone can rebuild every transaction, including Close.",
  },
  {
    q: "Is it on mainnet?",
    a: "Not yet. Scriven runs on the preprod test network with test ADA. The contracts have not been audited, so please do not use real funds.",
  },
  {
    q: "Which wallets work?",
    a: "Any CIP-30 wallet for funding and closing. To launch a vault or claim, the DRep needs a wallet that shares its DRep key (CIP-95), such as Lace or Eternl.",
  },
];

const GLOSSARY: [string, string][] = [
  ["DRep", "Delegated Representative. Someone who votes on Cardano governance on behalf of the ADA delegated to them."],
  ["Governance action", "A proposal the community votes on, such as a treasury withdrawal or a rule change."],
  ["Vault", "A smart-contract wallet that holds funders' ADA and pays one DRep under fixed rules."],
  ["Funder", "Anyone who deposits ADA into a vault before its term starts."],
  ["Term", "The window when the DRep can claim. Funding closes when it starts; closing opens when it ends."],
  ["Claim", "A single transaction where the DRep votes and receives pay for each newly voted action."],
  ["Close", "The final transaction after the term: the vault is retired and the rest is refunded."],
  ["Pro rata", "In proportion. If you put in 25% of the deposits, you get 25% of what is left."],
  ["Period cap", "The most the DRep can be paid in any 30 days, a ContractsLibrary limit."],
  ["Protocol fee", "2% of each payout, sent to the Scriven treasury and enforced by the vault's own script."],
  ["Preprod", "A Cardano test network. Its ADA (tADA) has no value and comes free from a faucet."],
  ["CIP-95 wallet", "A wallet that can share a DRep key and sign votes, such as Lace or Eternl."],
];

export function Docs() {
  const { active, progress } = useReading();
  const [menu, setMenu] = useState(false);
  const index = SECTIONS.findIndex((s) => s.id === active);
  const current = SECTIONS[index]!;
  const pick = (id: string) => {
    setMenu(false);
    setTimeout(() => goTo(id), 60);
  };
  useEffect(() => {
    const h = window.location.hash.slice(1);
    if (h) setTimeout(() => document.getElementById(h)?.scrollIntoView({ block: "start" }), 120);
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <header className="mb-10 grid gap-4 border-b border-line pb-10">
        <p className="flex items-center gap-2 font-display text-[0.75rem] font-semibold uppercase tracking-[0.16em] text-accent">
          <BookOpen className="h-4 w-4" aria-hidden /> Documentation
        </p>
        <h1 className="flex items-center gap-4 font-display text-[clamp(2.2rem,5vw,3.4rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
          <Mark size={52} draw /> Scriven docs
        </h1>
        <p className="max-w-[60ch] text-lg text-muted">Everything you need to fund a DRep, get paid as a DRep, or check a vault, in plain words.</p>
        <div className="flex flex-wrap gap-2">
          {[
            { href: "#start", t: "Get started", icon: Rocket },
            { href: "#use-cases", t: "Use cases", icon: Lightbulb },
            { href: "#faq", t: "FAQ", icon: HelpCircle },
          ].map((l) => (
            <a key={l.t} href={l.href} onClick={(e) => (e.preventDefault(), goTo(l.href.slice(1)))} className="press inline-flex items-center gap-1.5 rounded-full border border-line-strong px-3 py-1.5 text-sm hover:bg-fg/5">
              <l.icon className="h-3.5 w-3.5 text-accent" aria-hidden /> {l.t}
            </a>
          ))}
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:gap-12">
        <div className="sticky top-16 z-30 -mx-5 border-b border-line bg-bg/95 px-5 py-2 backdrop-blur lg:hidden">
          <button
            type="button"
            onClick={() => setMenu(true)}
            aria-expanded={menu}
            className="press flex w-full items-center gap-3 rounded-[10px] border border-line-strong px-3 py-2 text-left"
          >
            <PanelLeftOpen className="h-4 w-4 shrink-0 text-muted" aria-hidden />
            <current.icon className="h-4 w-4 shrink-0 text-accent" aria-hidden />
            <span className="min-w-0 flex-1 truncate font-display font-medium">{current.label}</span>
            <span className="shrink-0 text-xs text-muted tnum">
              {index + 1} / {SECTIONS.length}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted" aria-hidden />
          </button>
          <div className="mt-2">
            <Progress value={progress} />
          </div>
        </div>
        <Sheet
          open={menu}
          onClose={() => setMenu(false)}
          side="left"
          title={
            <span className="flex items-center gap-2 font-display font-semibold">
              <BookOpen className="h-4 w-4 text-accent" aria-hidden /> Scriven docs
            </span>
          }
        >
          <div className="grid gap-4 p-4">
            <div className="grid gap-1.5">
              <p className="flex justify-between text-xs text-muted">
                <span>Section {index + 1} of {SECTIONS.length}</span>
                <span className="tnum">{Math.round(progress * 100)}% read</span>
              </p>
              <Progress value={progress} />
            </div>
            <DocsMenu active={active} onPick={pick} layout="docs-active-sheet" />
          </div>
        </Sheet>

        <nav aria-label="Docs sections" className="hidden lg:sticky lg:top-24 lg:block lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto lg:pb-6">
          <div className="mb-5 grid gap-1.5 pr-2">
            <p className="flex justify-between text-xs text-muted">
              <span>Section {index + 1} of {SECTIONS.length}</span>
              <span className="tnum">{Math.round(progress * 100)}%</span>
            </p>
            <Progress value={progress} />
          </div>
          <DocsMenu active={active} onPick={goTo} layout="docs-active-side" />
        </nav>

        <article className="min-w-0 max-w-3xl">
          <Section id="overview" title="Overview" icon={Compass} lead="Scriven is a pay cheque for a Cardano DRep that only their own vote can sign.">
            <Cards
              cols="sm:grid-cols-3"
              items={[
                { icon: Users, t: "The problem", d: "On Cardano, a DRep who stays silent counts against treasury proposals. Nothing rewards them for showing up." },
                { icon: Vote, t: "The idea", d: "Pay the DRep in the same transaction as their vote. No vote, no pay. One payment per proposal." },
                { icon: Undo2, t: "The promise", d: "Whatever the DRep does not earn goes back to the people who funded it, in proportion." },
              ]}
            />
            <Tip>
              Scriven is built on ContractsLibrary's smart wallet and runs on the preprod test network. All amounts are test ADA.
            </Tip>
          </Section>

          <Section id="how" title="How it works" icon={Sparkles} lead="A vault moves through three stages, and anyone can check it at any time.">
            <Flow />
            <div className="mt-6">
              <Table
                head={["Stage", "When", "What happens"]}
                rows={[
                  [<span className="inline-flex items-center gap-2"><Coins className="h-4 w-4 text-accent" aria-hidden />Fund</span>, "Before the term starts", "Anyone deposits ADA. Each deposit is credited to the wallet that signed it."],
                  [<span className="inline-flex items-center gap-2"><Vote className="h-4 w-4 text-accent" aria-hidden />Vote and claim</span>, "During the term", "The DRep votes and is paid in one transaction, once per proposal, within the caps."],
                  [<span className="inline-flex items-center gap-2"><Undo2 className="h-4 w-4 text-accent" aria-hidden />Close</span>, "After the term ends", "Anyone closes the vault. Every funder gets their share of what is left."],
                ]}
              />
            </div>
          </Section>

          <Section id="roles" title="Who does what" icon={Users}>
            <Cards
              cols="sm:grid-cols-3"
              items={[
                { icon: UserCheck, t: "The DRep", d: "Launches the vault, sets the terms, votes and claims. Only this one DRep can ever be paid from it." },
                { icon: Coins, t: "Funders", d: "Deposit before the term starts, check the vault, and get refunded at the end. Anyone can be a funder." },
                { icon: Eye, t: "Anyone", d: "Can verify any vault, and close it once the term is over. The closer keeps a small reward." },
              ]}
            />
          </Section>

          <Section id="start" title="Getting started" icon={Rocket} lead="You need a Cardano wallet set to preprod and some free test ADA.">
            <Steps
              steps={[
                { t: "Install a wallet", d: "Lace or Eternl in your browser. DReps need one with governance (CIP-95) support, which both have." },
                { t: "Switch it to preprod", d: "In the wallet's settings, choose the preprod test network." },
                { t: "Get test ADA", d: <>Request free tADA from the <a className="text-fg underline" href="https://docs.cardano.org/cardano-testnets/tools/faucet" target="_blank" rel="noreferrer">Cardano faucet</a>. It has no real value.</> },
                { t: "Connect", d: "Click Connect at the top of this site and pick your wallet." },
              ]}
            />
            <Tip>Switching accounts in your wallet? Disconnect this site in the wallet's connected-sites list, then connect again.</Tip>
          </Section>

          <Section id="launch" title="Launch a vault" icon={Stamp} lead="For DReps. Takes a few minutes and three to six signatures.">
            <Steps
              steps={[
                { t: "Register as a DRep", d: "If your DRep key is new, the Launch page offers a one-click registration first (500 tADA deposit on preprod, returned when you retire)." },
                { t: "Set your terms", d: "Pay per vote, a 30-day cap, when funding closes and pay opens, when pay ends, the minimum deposit and your own opening deposit." },
                { t: "Launch", d: "Sign each step in your wallet: settings, publishing the vault's scripts, then minting the vault. If a step is interrupted, Resume picks up where it stopped." },
                { t: "Share the link", d: "Your vault appears in the Cheque book. Send its page to the people who want to fund you." },
              ]}
            />
            <Tip tone="warn">Terms can never change after launch. Give funders enough time: the term must start at least 10 minutes ahead and last at least an hour.</Tip>
          </Section>

          <Section id="fund" title="Fund a vault" icon={Coins} lead="For anyone who wants a DRep to keep showing up.">
            <Steps
              steps={[
                { t: "Open the vault", d: <>Find it in the <Link className="text-fg underline" to="/vaults">Cheque book</Link> and check the Verify tab first.</> },
                { t: "Choose an amount", d: "At least the vault's minimum. Tap a preset or type your own." },
                { t: "Deposit and sign", d: "Your deposit is credited to your wallet address. Depositing again adds to the same entry." },
              ]}
            />
            <Tip tone="warn">Deposits are locked until the term ends. Only fund what you are happy to leave in for the whole term.</Tip>
          </Section>

          <Section id="claim" title="Vote and claim" icon={Vote} lead="For the vault's DRep, during the term.">
            <Steps
              steps={[
                { t: "Connect your DRep wallet", d: "The same wallet that launched the vault. Other wallets can look, but cannot claim." },
                { t: "Pick your votes", d: "Choose Yes, No or Abstain on any open proposals. Proposals already paid show a Paid badge." },
                { t: "Check the summary", d: "It shows how much you receive, the 2% fee and how much of your 30-day cap is left." },
                { t: "Vote and claim", d: "Sign once. Your votes and your pay go on chain together." },
              ]}
            />
            <Tip>Voting on several proposals at once is fine: one transaction, paid once for each new one.</Tip>
          </Section>

          <Section id="close" title="Close and refunds" icon={Undo2} lead="After the term ends, anyone can close a vault.">
            <Cards
              items={[
                { icon: Scale, t: "Fair split", d: "What is left, minus about 1 ADA in fees, is split by how much each funder put in. Shares below 2 ADA go to the largest funder." },
                { icon: HandCoins, t: "Closer's reward", d: "The closer gets the vault's script deposits back (about 8 to 10 tADA), so closing is worth someone's time." },
                { icon: Hourglass, t: "No deadline", d: "There is no rush. Funds wait safely in the vault until someone closes it." },
                { icon: Receipt, t: "One transaction", d: "Every refund is paid in the same transaction that retires the vault. Nobody can skip a funder." },
              ]}
            />
          </Section>

          <Section id="verify" title="Verify a vault" icon={ShieldCheck} lead="Do this before you fund. It takes a few seconds and needs no wallet.">
            <Steps
              steps={[
                { t: "Open the Verify tab", d: "Your browser rebuilds every script from the vault's public record." },
                { t: "Read the checks", d: "Each one compares what the vault should be with what is on chain, and the last one checks its terms are within Scriven's safe limits. All should show a tick." },
                { t: "Check the terms", d: "The Terms card lists pay per vote, the 30-day cap, how long paid actions are remembered, the smallest refund, the close fee cap and the protocol fee. The full record can be downloaded." },
              ]}
            />
          </Section>

          <Section id="use-cases" title="Use cases" icon={Lightbulb} lead="Ten ways people can use a vault today.">
            <Stagger className="grid gap-3 sm:grid-cols-2">
              {USE_CASES.map((u, n) => (
                <Item key={u.t} className="flex gap-3.5 rounded-[12px] border border-line p-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-accent/12">
                    <u.icon className="h-5 w-5 text-accent" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="font-display font-semibold"><span className="mr-1.5 text-muted tnum">{String(n + 1).padStart(2, "0")}</span>{u.t}</p>
                    <p className="mt-1 text-[0.93rem] leading-relaxed text-muted">{u.d}</p>
                  </div>
                </Item>
              ))}
            </Stagger>
          </Section>

          <Section id="costs" title="Costs and fees" icon={Receipt} lead="Measured on preprod. Mainnet amounts are similar.">
            <Table
              head={["Action", "Who pays", "About"]}
              rows={[
                ["Launch a vault", "DRep", "118 ADA plus your opening deposit. About 105 ADA is a one-time cost of storing the vault's scripts on chain; about 10 ADA comes back as deposits to whoever closes."],
                ["Deposit", "Funder", "Under 1 ADA in network fees."],
                ["Vote and claim", "DRep", "Under 1 ADA in network fees, plus the 2% protocol fee taken from the payout."],
                ["Close", "The vault", "About 1 ADA from the vault (never more than 3). The closer receives 8 to 10 ADA in returned deposits."],
              ]}
            />
            <Tip>
              <span className="inline-flex items-center gap-1.5 font-medium"><Percent className="h-4 w-4" aria-hidden /> The 2% protocol fee</span> is how Scriven sustains itself. It is
              built into each vault at launch, shown before anyone funds, charged only on payouts and never on deposits or refunds, and the scripts cap it at 10%.
            </Tip>
          </Section>

          <Section id="safety" title="Safety" icon={Lock} lead="What the Cardano ledger guarantees, and what it does not.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Reveal className="rounded-[12px] border border-accent/40 p-4">
                <p className="flex items-center gap-2 font-display font-semibold"><BadgeCheck className="h-4 w-4 text-accent" aria-hidden /> Enforced on chain</p>
                <ul className="mt-3 grid gap-2 text-[0.93rem] text-muted">
                  {["No vote, no pay", "One payment per proposal, remembered for at least 70 days", "Pay only during the term", "Capped per vote and per 30 days", "Rules frozen at launch", "Refunds owed to every funder, never set up as dust", "Close fee at most 3 ADA", "No proposals or donations hidden in a claim", "2% fee, never more than 10%"].map((t) => (
                    <li key={t} className="flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />{t}</li>
                  ))}
                </ul>
              </Reveal>
              <Reveal delay={0.06} className="rounded-[12px] border border-void/40 p-4">
                <p className="flex items-center gap-2 font-display font-semibold"><ShieldAlert className="h-4 w-4 text-void" aria-hidden /> Good to know</p>
                <ul className="mt-3 grid gap-2 text-[0.93rem] text-muted">
                  {[
                    "It pays for voting, not for voting well",
                    "A DRep could vote on proposals they made, but each one locks a large deposit",
                    "Deposits cannot leave before the term ends",
                    "One claim per block per vault",
                    "Unaudited, test network only",
                  ].map((t) => (
                    <li key={t} className="flex items-start gap-2"><ListChecks className="mt-0.5 h-3.5 w-3.5 shrink-0 text-void" aria-hidden />{t}</li>
                  ))}
                </ul>
              </Reveal>
            </div>
          </Section>

          <Section id="faq" title="Frequently asked questions" icon={HelpCircle}>
            <Faq items={FAQ} />
          </Section>

          <Section id="glossary" title="Glossary" icon={BookOpen}>
            <Reveal>
              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[11rem_1fr]">
                {GLOSSARY.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="font-display font-semibold">{k}</dt>
                    <dd className="text-[0.93rem] leading-relaxed text-muted">{v}</dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </Section>

          <Section id="developers" title="For developers" icon={FileCode2} lead="Scriven is open source: Aiken validators, a TypeScript library on Mesh, and this web app.">
            <Cards
              items={[
                { icon: Lock, t: "Four new scripts", d: <><code className="font-mono text-[0.85em]">vote_gate</code>, <code className="font-mono text-[0.85em]">funder_ledger</code>, <code className="font-mono text-[0.85em]">scriven_admin</code> and <code className="font-mono text-[0.85em]">protocol_fee</code>, on top of the unchanged ContractsLibrary smart wallet.</> },
                { icon: Repeat1, t: "Public records", d: <>Each launch stores the vault's deployment record under transaction metadata label <code className="font-mono text-[0.85em]">7741</code>, so every vault is found and rebuilt from chain data.</> },
                { icon: Wrench, t: "Run it yourself", d: <><code className="font-mono text-[0.85em]">just build</code>, <code className="font-mono text-[0.85em]">just test</code> (including a devnet end-to-end test) and <code className="font-mono text-[0.85em]">just frontend</code>.</> },
                { icon: Droplets, t: "Bring your own indexer", d: "The app reads chain data through a small proxy in the Blockfrost API shape, so any compatible indexer works." },
              ]}
            />
            <Stagger className="mt-5 flex flex-wrap gap-2">
              {[
                { href: REPO, t: "Source code" },
                { href: `${REPO}/blob/main/spec/scriven.md`, t: "Protocol specification" },
                { href: `${REPO}/blob/main/README.md`, t: "README and deployed scripts" },
                { href: `${REPO}/blob/main/docs/scriven-pitch.pdf`, t: "Pitch deck" },
              ].map((l) => (
                <Item key={l.t}>
                  <a href={l.href} target="_blank" rel="noreferrer" className="press inline-flex items-center gap-1.5 rounded-[10px] border border-line-strong px-3 py-2 text-sm hover:bg-fg/5">
                    {l.t} <ExternalLink className="h-3.5 w-3.5 text-muted" aria-hidden />
                  </a>
                </Item>
              ))}
            </Stagger>
          </Section>

          <Reveal className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-line-strong bg-cheque p-6">
            <p className="flex items-center gap-3 font-display text-lg font-semibold">
              <CalendarClock className="h-5 w-5 text-accent" aria-hidden /> Ready to try it?
            </p>
            <div className="flex flex-wrap gap-2">
              <Link to="/vaults" className="press inline-flex items-center gap-1.5 rounded-[10px] bg-fg px-4 py-2.5 font-display text-[0.95rem] font-medium text-bg">
                Open the cheque book <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link to="/launch" className="press inline-flex items-center gap-1.5 rounded-[10px] border border-line-strong px-4 py-2.5 font-display text-[0.95rem] font-medium hover:bg-fg/5">
                Launch a vault
              </Link>
            </div>
          </Reveal>
        </article>
      </div>
    </div>
  );
}
