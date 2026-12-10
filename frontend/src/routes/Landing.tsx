import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  BadgeCheck,
  CalendarRange,
  Coins,
  EyeOff,
  FileCode2,
  FlaskConical,
  Gauge,
  KeyRound,
  Library,
  Lock,
  Percent,
  Plug,
  Receipt,
  RefreshCcw,
  Repeat1,
  ShieldCheck,
  ShieldX,
  Undo2,
  Users,
  Vote,
  Wallet,
} from "lucide-react";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";

const LiveBook = lazy(() => import("./LiveBook"));

import { Cheque, type ChequeState, type VoteMark } from "../components/Cheque";
import { ButtonLink } from "../components/ui";
import { Chip, CountUp, Item, Reveal, Stagger, Stat } from "../components/visual";

gsap.registerPlugin(ScrollTrigger);

const SPECIMEN_DREP = "drep1specimen0vote0releases0pay0once0per0action";

function Hero() {
  const [state, setState] = useState<ChequeState>("void");
  useEffect(() => {
    const t = setTimeout(() => setState("cleared"), 1300);
    return () => clearTimeout(t);
  }, []);
  return (
    <section className="mx-auto max-w-6xl px-5 pb-20 pt-14 sm:pt-20">
      <div className="mx-auto max-w-3xl text-center">
        <motion.h1
          initial={{ opacity: 0, transform: "translateY(10px)" }}
          animate={{ opacity: 1, transform: "translateY(0px)" }}
          transition={{ duration: 0.6, ease: [0.23, 1, 0.32, 1] }}
          className="text-balance font-display text-[clamp(2.6rem,6.4vw,4.75rem)] font-semibold leading-[1.02] tracking-[-0.035em]"
        >
          Pay that only a vote can sign.
        </motion.h1>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.12 }}
          className="mx-auto mt-6 flex max-w-[44rem] flex-wrap justify-center gap-2"
        >
          <Chip icon={Vote} tone="accent">The vote is the signature</Chip>
          <Chip icon={Repeat1}>Once per action</Chip>
          <Chip icon={Undo2}>Leftovers refunded</Chip>
          <Chip icon={Percent}>2% protocol fee</Chip>
        </motion.div>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="mt-8 flex flex-wrap justify-center gap-3"
        >
          <ButtonLink to="/vaults">
            Open the cheque book <ArrowRight className="h-4 w-4" aria-hidden />
          </ButtonLink>
          <ButtonLink to="/launch" variant="ghost">
            Launch a vault
          </ButtonLink>
        </motion.div>
      </div>
      <motion.div
        initial={{ opacity: 0, transform: "translateY(18px) rotate(-0.6deg)" }}
        animate={{ opacity: 1, transform: "translateY(0px) rotate(-0.6deg)" }}
        transition={{ duration: 0.8, delay: 0.25, ease: [0.23, 1, 0.32, 1] }}
        className="mx-auto mt-14 max-w-4xl"
      >
        <Cheque
          serial="SPECIMEN"
          payee={SPECIMEN_DREP}
          amount="10.00"
          vote={state === "void" ? null : "yes"}
          state={state}
          stub={{
            title: "Counterfoil",
            lines: [
              { k: "Pays", v: "Yes and No votes" },
              { k: "Each action", v: "Once" },
              { k: "Leftover", v: "Refunded pro rata" },
            ],
          }}
          micr="SPECIMEN  :  vote and payout in one transaction  :  metadata 7741"
        />
      </motion.div>
    </section>
  );
}

type Step = {
  title: string;
  body: string;
  icon: typeof Vote;
  cheque: { state: ChequeState; vote: VoteMark; stamp?: string; tone?: "accent" | "void" };
  funded: string;
  funders: number;
  paid: string;
};

const STEPS: Step[] = [
  {
    title: "Issued",
    body: "Terms compiled into scripts.",
    icon: Receipt,
    cheque: { state: "void", vote: null },
    funded: "0.00",
    funders: 0,
    paid: "0.00",
  },
  {
    title: "Funded",
    body: "Every signer credited.",
    icon: Coins,
    cheque: { state: "void", vote: null },
    funded: "85.00",
    funders: 3,
    paid: "0.00",
  },
  {
    title: "Signed by a vote",
    body: "Vote and payout, one transaction.",
    icon: Vote,
    cheque: { state: "signed", vote: "yes" },
    funded: "85.00",
    funders: 3,
    paid: "10.00",
  },
  {
    title: "Paid once",
    body: "A second claim bounces.",
    icon: ShieldCheck,
    cheque: { state: "cleared", vote: "no", stamp: "Refused", tone: "void" },
    funded: "85.00",
    funders: 3,
    paid: "10.00",
  },
  {
    title: "Cleared and refunded",
    body: "Leftovers back, pro rata.",
    icon: RefreshCcw,
    cheque: { state: "cleared", vote: "yes", stamp: "Cleared" },
    funded: "85.00",
    funders: 3,
    paid: "10.00",
  },
];

const REFUNDS = [
  { who: "addr_test1…drep", put: 5, back: "4.35" },
  { who: "addr_test1…f1", put: 50, back: "43.53" },
  { who: "addr_test1…f2", put: 30, back: "26.12" },
];

function Crank() {
  const wrap = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const reduce = useReducedMotion();

  useLayoutEffect(() => {
    if (!wrap.current) return;
    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: wrap.current,
        start: "top top",
        end: "bottom bottom",
        onUpdate: (self) => {
          setI(Math.min(STEPS.length - 1, Math.floor(self.progress * STEPS.length)));
          if (rail.current) rail.current.style.transform = `scaleY(${self.progress})`;
        },
      });
    }, wrap);
    return () => ctx.revert();
  }, []);

  const step = STEPS[i]!;
  return (
    <section ref={wrap} className="relative border-y border-line bg-bg2" style={{ height: `${STEPS.length * 85}vh` }}>
      <div className="sticky top-16 flex min-h-[calc(100dvh-4rem)] items-center">
        <div className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] gap-8 px-5 py-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-14">
          <div className="flex min-w-0 gap-5">
            <div className="relative w-px shrink-0 bg-line" aria-hidden>
              <div ref={rail} className="absolute inset-0 origin-top bg-accent" style={{ transform: "scaleY(0)" }} />
            </div>
            <ol className="grid min-w-0 content-center gap-4 lg:gap-6">
              {STEPS.map((s, n) => {
                const active = n === i;
                const Icon = s.icon;
                return (
                  <li key={s.title} className={`transition-opacity duration-300 ${active ? "opacity-100" : "opacity-40"}`}>
                    <p className="flex items-center gap-2 font-display text-lg font-semibold tracking-[-0.01em]">
                      <Icon className={`h-[18px] w-[18px] ${active ? "text-accent" : "text-muted"}`} aria-hidden />
                      {s.title}
                    </p>
                    <AnimatePresence initial={false}>
                      {active && (
                        <motion.p
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
                          className="overflow-hidden pt-1.5 text-[0.95rem] leading-relaxed text-muted"
                        >
                          {s.body}
                        </motion.p>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="min-w-0">
            <Cheque
              serial="SPECIMEN"
              payee={SPECIMEN_DREP}
              amount="10.00"
              vote={step.cheque.vote}
              state={step.cheque.state}
              stamp={step.cheque.stamp}
              stampTone={step.cheque.tone}
              stampDelay={0.15}
              stub={{
                title: "Counterfoil",
                lines: [
                  { k: "Funded", v: `${step.funded} ADA` },
                  { k: "Funders", v: step.funders },
                  { k: "Paid out", v: `${step.paid} ADA` },
                ],
              }}
              micr={
                i >= 2
                  ? "vote  :  withdraw-0 vote_gate  :  payout 10 ADA  :  one transaction"
                  : "terms compiled into vote_gate, funder_ledger, scriven_admin"
              }
            />
            <div className="mt-5 grid min-h-[5.5rem] grid-cols-3 gap-3">
              <AnimatePresence>
                {i === STEPS.length - 1 &&
                  REFUNDS.map((r, n) => (
                    <motion.div
                      key={r.who}
                      initial={reduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(-14px) rotate(-2deg)" }}
                      animate={{ opacity: 1, transform: "translateY(0px) rotate(0deg)" }}
                      exit={{ opacity: 0, transition: { duration: 0.12 } }}
                      transition={{ duration: 0.4, delay: 0.25 + n * 0.06, ease: [0.23, 1, 0.32, 1] }}
                      className="rounded-[10px] border border-dashed border-line-strong bg-cheque px-3 py-2.5"
                    >
                      <p className="truncate font-mono text-[0.68rem] text-muted">{r.who}</p>
                      <p className="font-display text-lg font-semibold tnum">{r.back} ADA</p>
                      <p className="text-[0.7rem] text-muted">put in {r.put} ADA</p>
                    </motion.div>
                  ))}
              </AnimatePresence>
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted"><FlaskConical className="h-3.5 w-3.5" aria-hidden /> Amounts from the devnet test</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function OneTransaction() {
  const ref = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        "[data-wire]",
        { strokeDashoffset: 1 },
        {
          strokeDashoffset: 0,
          ease: "none",
          stagger: 0.15,
          scrollTrigger: { trigger: ref.current, start: "top 80%", end: "center 45%", scrub: 0.6 },
        },
      );
    }, ref);
    return () => ctx.revert();
  }, []);

  const rows = [
    { k: "Voting procedure", v: "drep votes Yes on action 7f3a…#0", icon: Vote },
    { k: "Withdraw 0: vote_gate", v: "reads tx.votes, records the action as paid", icon: BadgeCheck },
    { k: "Withdraw 0: period limit, fee cap", v: "ContractsLibrary scripts, unchanged", icon: Gauge },
    { k: "Output", v: "9.80 ADA to the DRep", icon: Coins },
    { k: "Withdraw 0: protocol_fee", v: "0.20 ADA to the treasury", icon: Percent },
  ];
  const checks = [
    { t: "This DRep's vote is inside", icon: Vote },
    { t: "Each action pays once", icon: ShieldCheck },
    { t: "Only during the term", icon: CalendarRange },
    { t: "Under the period and fee caps", icon: Gauge },
  ];
  return (
    <section className="mx-auto grid max-w-6xl gap-12 px-5 py-24 lg:grid-cols-2">
      <div>
        <h2 className="text-balance font-display text-[clamp(1.9rem,3.6vw,2.75rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
          One transaction. Vote and pay, inseparable.
        </h2>
        <Stagger as="ul" className="mt-8 grid gap-3">
          {checks.map((c) => (
            <Item as="li" key={c.t} className="flex items-center gap-3 text-[0.98rem]">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent/12">
                <c.icon className="h-4 w-4 text-accent" aria-hidden />
              </span>
              {c.t}
            </Item>
          ))}
        </Stagger>
      </div>
      <div className="relative rounded-[14px] border border-line-strong bg-cheque p-5 sm:p-6">
        <p className="font-mono text-xs text-muted">transaction</p>
        <div className="relative mt-4 grid gap-3 pl-8">
          <svg ref={ref} className="absolute left-0 top-0 h-full w-8" viewBox="0 0 32 500" preserveAspectRatio="none" aria-hidden>
            {rows.map((_, n) => (
              <path
                key={n}
                data-wire
                d={`M12 0 V${50 + n * 100} H32`}
                pathLength={1}
                strokeDasharray="1"
                fill="none"
                stroke="var(--accent)"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {rows.map((r) => (
            <div key={r.k} className="flex items-start gap-3 rounded-[10px] border border-line bg-bg/50 px-3.5 py-3">
              <r.icon className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
              <div className="min-w-0">
                <p className="font-display text-[0.95rem] font-medium">{r.k}</p>
                <p className="text-sm text-muted">{r.v}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Numbers() {
  const stats = [
    { icon: ShieldX, value: 49, label: "attack tests, all rejected" },
    { icon: FileCode2, value: 4, label: "new Aiken scripts" },
    { icon: Library, value: 6, label: "ContractsLibrary parts reused" },
    { icon: Percent, value: 2, label: "protocol fee, enforced", suffix: "%" },
  ];
  return (
    <section className="border-t border-line">
      <Stagger className="mx-auto grid max-w-6xl grid-cols-2 gap-3 px-5 py-16 md:grid-cols-4">
        {stats.map((s) => (
          <Item key={s.label}>
            <Stat icon={s.icon} value={<CountUp value={s.value} format={(n) => `${Math.round(n)}${s.suffix ?? ""}`} />} label={s.label} />
          </Item>
        ))}
      </Stagger>
    </section>
  );
}

function Composition() {
  const library = [
    { icon: Wallet, t: "Smart wallet" },
    { icon: KeyRound, t: "Settings" },
    { icon: Gauge, t: "Period limit" },
    { icon: Receipt, t: "Fee cap" },
    { icon: Plug, t: "Withdraw-0 helpers" },
    { icon: EyeOff, t: "No hidden outflows" },
  ];
  const added = [
    { icon: Vote, k: "vote_gate", v: "Pays only with this DRep's vote" },
    { icon: Users, k: "funder_ledger", v: "Who funded, how much" },
    { icon: Lock, k: "scriven_admin", v: "Frozen rules, refund-only close" },
    { icon: Percent, k: "protocol_fee", v: "2% of each payout" },
  ];
  return (
    <section className="mx-auto max-w-6xl px-5 py-24">
      <Reveal>
        <h2 className="max-w-[24ch] text-balance font-display text-[clamp(1.9rem,3.6vw,2.75rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
          A ContractsLibrary wallet, four new scripts.
        </h2>
      </Reveal>
      <div className="mt-10 grid gap-10 md:grid-cols-2">
        <div>
          <p className="flex items-center gap-2 font-display font-semibold"><Library className="h-4 w-4 text-muted" aria-hidden /> Library, unchanged</p>
          <Stagger className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {library.map((l) => (
              <Item key={l.t} className="grid justify-items-start gap-2 rounded-[10px] border border-line p-3">
                <l.icon className="h-5 w-5 text-muted" aria-hidden />
                <span className="text-sm">{l.t}</span>
              </Item>
            ))}
          </Stagger>
        </div>
        <div>
          <p className="flex items-center gap-2 font-display font-semibold"><FileCode2 className="h-4 w-4 text-accent" aria-hidden /> New, in Aiken</p>
          <Stagger className="mt-4 grid gap-2 sm:grid-cols-2">
            {added.map((a) => (
              <Item key={a.k} className="grid gap-2 rounded-[10px] border border-accent/40 bg-cheque p-3">
                <a.icon className="h-5 w-5 text-accent" aria-hidden />
                <span className="font-mono text-sm text-accent">{a.k}</span>
                <span className="text-sm text-muted">{a.v}</span>
              </Item>
            ))}
          </Stagger>
        </div>
      </div>
    </section>
  );
}

function Close() {
  return (
    <section className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-5 py-20 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="max-w-[20ch] text-balance font-display text-[clamp(1.7rem,3vw,2.4rem)] font-semibold leading-[1.1] tracking-[-0.03em]">
          Verify it. Fund it. Get paid by voting.
        </h2>
        <div className="flex gap-3">
          <ButtonLink to="/vaults">
            Open the cheque book <ArrowRight className="h-4 w-4" aria-hidden />
          </ButtonLink>
          <ButtonLink to="/launch" variant="ghost">
            Launch a vault
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}

export function Landing() {
  return (
    <>
      <Hero />
      <Crank />
      <OneTransaction />
      <Numbers />
      <Suspense fallback={<section className="h-[28rem] border-t border-line bg-bg2" />}>
        <LiveBook />
      </Suspense>
      <Composition />
      <Close />
    </>
  );
}
