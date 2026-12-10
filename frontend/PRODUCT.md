# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Vite, React, Tailwind CSS, Framer Motion, GSAP with ScrollTrigger, lucide-react, pnpm. Hosted on Vercel; a serverless function proxies Blockfrost so the project key never reaches the browser. Chain logic is the repo's own off-chain library (`../off-chain/src/scriven.ts`, Mesh 2) imported directly.

## Users

- **Funders**: ADA holders, DAOs and community treasuries who want a DRep to be paid for actually voting, not for being registered. They open a vault, check it is what it claims, deposit before the term starts, and get a pro-rata refund of what is left at the end.
- **DReps**: Conway delegated representatives who launch a vault with their own terms, then vote and get paid in the same transaction.
- **Keepers**: anyone who closes a finished vault; they keep the returned script deposits.
- **Hackathon judges** (Cardano DevX Hackathon, December 2026) evaluating the demo and the code.

## Product Purpose

Scriven is a ContractsLibrary smart wallet that pays one DRep only in a transaction carrying that DRep's own Conway vote, once per governance action, within a pay term and a spending cap. After the term anyone can close it and every funder gets their pro-rata share back. Success: a funder can verify a vault from chain data alone, and a DRep's pay is provably tied to votes cast.

## Positioning

The vote is the signature that releases pay. No oracle, no off-chain attestation, no trusted reporter: the ledger's own vote procedures are read by the validator in the same transaction that moves the ADA.

## Operating Context

- Cardano preprod for the public demo; a local Yaci DevKit devnet for the end-to-end test.
- CIP-30 browser wallets with CIP-95 (DRep key) support, such as Eternl or Lace.
- Vaults are discovered on chain: launch transactions publish their deployment record under metadata label 7741.

## Capabilities and Constraints

- Flows: Explore vaults, Launch (DRep, three to five transactions), Fund, Vote and claim, Close, Verify.
- Terms per vault: pay per vote, whether Abstain pays, term start and end, minimum deposit, maximum funders, a period spending cap, payout and close fee caps, a minimum refund payout.
- Deposits only before term start; pay only inside the term; close only after term end.
- Tx size limit 16 KiB forces reference scripts, published once per vault.
- Undecided: mainnet launch, governance action browsing beyond what Blockfrost lists.

## Brand Commitments

- Name: Scriven (from scrivener, one who writes and records).
- Mark: the Signature S, one unbroken signature stroke ending in a seal dot. Meaning: signed once, paid once.
- Palette from the existing pitch deck: ink #0F1B2D, paper #F4F1EA, paper2 #EAE5D9, teal #1A7F64 (light) and #5FD1AE (dark).
- Type from the pitch deck: Space Grotesk for display and the wordmark, Inter for text, JetBrains Mono for hashes and on-chain values.
- Copy: no em-dashes, short labels, show rather than tell.

## Evidence on Hand

- Devnet end-to-end test with real Conway votes (`off-chain/src/scriven.integration.test.ts`).
- 74 Aiken checks covering the validators (`on-chain/lib/scriven/*.test.ak`).
- Spec: `spec/scriven.md`.
- No users, testimonials, TVL or partner claims exist. Do not invent them.

## Product Principles

1. Verify before you fund: every claim on screen is derived from chain data and the published deployment record.
2. Pay follows the vote, in the same transaction, never separately.
3. Anyone can close; nobody can keep the funders' leftover.
4. Show the mechanism moving, not paragraphs about it.

## Accessibility & Inclusion

WCAG AA contrast in both themes, keyboard operable flows, reduced-motion respected for every animation.
