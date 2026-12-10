import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  BadgeCheck,
  CalendarRange,
  Coins,
  Gauge,
  Receipt,
  RefreshCcw,
  ShieldCheck,
  Vote,
} from "lucide-react";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";

const LiveBook = lazy(() => import("./LiveBook"));

import { Cheque, type ChequeState, type VoteMark } from "../components/Cheque";
import { ButtonLink } from "../components/ui";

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
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.12 }}
          className="mx-auto mt-5 max-w-[56ch] text-pretty text-lg text-muted"
        >
          Scriven pays a Cardano DRep in the same transaction as their vote, once per governance action.
          Whatever is left goes back to the funders.
        </motion.p>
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
    body: "A DRep launches a vault. Pay per vote, term dates and spending caps are compiled into its scripts.",
    icon: Receipt,
    cheque: { state: "void", vote: null },
    funded: "0.00",
    funders: 0,
    paid: "0.00",
  },
  {
    title: "Funded",
    body: "Funders deposit before the term opens. The ledger script credits every address that signs.",
    icon: Coins,
    cheque: { state: "void", vote: null },
    funded: "85.00",
    funders: 3,
    paid: "0.00",
  },
  {
    title: "Signed by a vote",
    body: "The DRep votes. The Conway vote and the payout sit in one transaction, so the vote is the signature.",
    icon: Vote,
    cheque: { state: "signed", vote: "yes" },
    funded: "85.00",
    funders: 3,
    paid: "10.00",
  },
  {
    title: "Paid once",
    body: "Claim the same action again and vote_gate refuses the whole transaction. Each action pays once.",
    icon: ShieldCheck,
    cheque: { state: "cleared", vote: "no", stamp: "Refused", tone: "void" },
    funded: "85.00",
    funders: 3,
    paid: "10.00",
  },
  {
    title: "Cleared and refunded",
    body: "After the term anyone can close the vault. Every funder gets back their share of what is left.",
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
            <p className="mt-2 text-xs text-muted">Illustrative amounts, the same as the devnet end-to-end test.</p>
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
    { k: "Output", v: "10 ADA from the vault to the DRep", icon: Coins },
  ];
  const checks = [
    { t: "A vote by this DRep is in the transaction", icon: Vote },
    { t: "Each action is paid once, remembered for its lifetime", icon: ShieldCheck },
    { t: "Inside the pay term only", icon: CalendarRange },
    { t: "Under the per-period cap and the fee cap", icon: Gauge },
  ];
  return (
    <section className="mx-auto grid max-w-6xl gap-12 px-5 py-24 lg:grid-cols-2">
      <div>
        <h2 className="text-balance font-display text-[clamp(1.9rem,3.6vw,2.75rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
          One transaction. The vote and the pay cannot be separated.
        </h2>
        <ul className="mt-8 grid gap-3">
          {checks.map((c) => (
            <li key={c.t} className="flex items-center gap-3 text-[0.98rem]">
              <c.icon className="h-[18px] w-[18px] shrink-0 text-accent" aria-hidden />
              {c.t}
            </li>
          ))}
        </ul>
      </div>
      <div className="relative rounded-[14px] border border-line-strong bg-cheque p-5 sm:p-6">
        <p className="font-mono text-xs text-muted">transaction</p>
        <div className="relative mt-4 grid gap-3 pl-8">
          <svg ref={ref} className="absolute left-0 top-0 h-full w-8" viewBox="0 0 32 400" preserveAspectRatio="none" aria-hidden>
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

function Composition() {
  const library = [
    "Smart wallet validator with its mint, deposit, spend and close parts",
    "Settings instance holding the DRep's payment key",
    "Lovelace spending period limit",
    "Fee cap",
    "Withdraw-0 registration and script authorizer helpers",
  ];
  const added = [
    { k: "vote_gate", v: "pays only for actions this DRep votes on in the same transaction, once each" },
    { k: "funder_ledger", v: "credits every deposit to the signing address, before the term opens" },
    { k: "scriven_admin", v: "mints the vault once, then closes it with pro-rata refunds after the term" },
  ];
  return (
    <section className="mx-auto max-w-6xl px-5 py-24">
      <h2 className="max-w-[24ch] text-balance font-display text-[clamp(1.9rem,3.6vw,2.75rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
        A ContractsLibrary wallet with three new scripts.
      </h2>
      <div className="mt-10 grid gap-10 md:grid-cols-2">
        <div>
          <p className="font-display font-semibold">From the library, unchanged</p>
          <ul className="mt-4 grid gap-2.5">
            {library.map((l) => (
              <li key={l} className="flex gap-2.5 text-muted">
                <span className="mt-2.5 h-px w-3 shrink-0 bg-line-strong" aria-hidden />
                {l}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-display font-semibold">Written for Scriven, in Aiken</p>
          <dl className="mt-4 grid gap-3">
            {added.map((a) => (
              <div key={a.k} className="rounded-[10px] border border-line px-3.5 py-3">
                <dt className="font-mono text-sm text-accent">{a.k}</dt>
                <dd className="text-sm text-muted">{a.v}</dd>
              </div>
            ))}
          </dl>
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
          Check a vault from chain data, then fund it.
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
      <Suspense fallback={<section className="h-[28rem] border-t border-line bg-bg2" />}>
        <LiveBook />
      </Suspense>
      <Composition />
      <Close />
    </>
  );
}
