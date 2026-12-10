# Scriven

**A DRep is paid only in the transaction that carries their own vote, once per governance action, and funders get the rest back pro rata.**

Live on preprod: **https://scriven-tau.vercel.app**

Scriven is a [ContractsLibrary](https://github.com/input-output-hk/contracts-library) smart wallet with three new Aiken scripts. Funders lock ADA in a vault for one DRep. The DRep can take `per_vote` from the vault only in a transaction whose Conway `votes` field contains that DRep's own vote, at most once per action. After the term, anyone can close the vault and every funder is refunded their share of what is left.

The mark is one unbroken signature stroke ending in a seal: signed once, paid once.

## Why

A treasury withdrawal needs Yes from 67% of active DRep stake, and an active DRep who stays silent counts against it. Nothing on chain rewards a DRep for showing up. CIP-0149 describes DRep pay as metadata only. Scriven makes the pay conditional on the vote itself, enforced by the ledger and the validators, with no ledger change.

## How a vault lives

| Step | Who | What the chain enforces |
|---|---|---|
| Launch | DRep | Rules are compiled into the scripts; the admin approves no permission change, so they are frozen. |
| Fund | Anyone | Deposits only before `term_start`; each is credited to the address that signs. |
| Vote and claim | DRep | One transaction: a Conway vote plus a payout of at most `per_vote` for each action not yet paid. |
| Re-vote | DRep | Allowed by the ledger, but the action is already recorded as paid, so no second payout. |
| Close | Anyone | Only after `term_end`; every funder must receive `floor(pot * amount / total)`; the closer keeps the script deposits. |

## What is ContractsLibrary and what is new

| Part | Source |
|---|---|
| Smart wallet validator with its mint, deposit, spend and close parts | ContractsLibrary, unchanged |
| Settings instance holding the DRep's payment key (threshold 1) | ContractsLibrary, unchanged |
| `lovelace_spending_period_limit` (cap per 30 days) and `fee_cap` | ContractsLibrary, unchanged |
| `no_hidden_outflows`, withdraw-0 registration helpers, script authorizer | ContractsLibrary, unchanged |
| [`vote_gate`](on-chain/lib/scriven/vote_gate_logic.ak): spender, pays only with the DRep's vote, once per action | New |
| [`funder_ledger`](on-chain/lib/scriven/funder_ledger_logic.ak): depositor, records who funded and how much | New |
| [`scriven_admin`](on-chain/lib/scriven/admin_logic.ak): the wallet's admin, launch once and close with refunds, nothing else | New |
| [`off-chain/src/scriven.ts`](off-chain/src/scriven.ts): derives every script from a public record, builds every transaction as Mesh 2 parts | New |
| [`frontend/`](frontend): the web app | New |

The full protocol, with every validator rule and invariant, is in [spec/scriven.md](spec/scriven.md).

## On preprod

A vault launched through the web app with a CIP-95 wallet:

| | |
|---|---|
| DRep | `drep1ygfdesath9rc2fsg59zpscppp9gr5nnym5hsh30g7qvtssc24kd5y` |
| DRep registration | [`63d80322…`](https://preprod.cardanoscan.io/transaction/63d803223dfd5efdb80322ac1fd5c68f9c19a20675a4a1cc399e08dc08998f23) |
| Launch step 1 (Settings, admin) | [`016fee73…`](https://preprod.cardanoscan.io/transaction/016fee73c4fef7722579cceb1eab97e4dd11cee7a0a4fa3c68f5c9c7b1b62d36) |
| Reference scripts | [`895bcd3e…`](https://preprod.cardanoscan.io/transaction/895bcd3ea845da2fe806a2e4ee2d074172ea4728c14ea4c14587afdee0c0bfeb), [`3d0c8c55…`](https://preprod.cardanoscan.io/transaction/3d0c8c555881292fa630ad3d48fac1fc319320d1ffc38ddef3540f549846c711) |
| Launch step 2 (vault, registry record) | [`ab37c0fb…`](https://preprod.cardanoscan.io/transaction/ab37c0fb163f913d57e8fe61ee172cab3bf40053b19fd31f013bd0f32d5ea819) |
| Deposits | [`c8b81d81…`](https://preprod.cardanoscan.io/transaction/c8b81d8149d0d525b86b57e2c75681076dde7dc3c81ff64bfed0ac8bfcbb9f04), [`8bf34301…`](https://preprod.cardanoscan.io/transaction/8bf34301f6845e014686ddf8fea726b39ed02786807b123794c584c35bd7d8f3) |
| Vault address | `addr_test1wrm9knues90pu4pp4pt6xx0ts69zl6rrczm2rfge80g7lug6n0yxy` |

Every vault is listed from the chain: launch step 2 carries the vault's public deployment record under metadata label `7741`, and the app's Verify tab re-derives every script hash from it and checks the live vault against it.

## Run it

Requirements: [Aiken](https://aiken-lang.org) v1.1.24, Node 22+, pnpm, [just](https://github.com/casey/just), and [Yaci DevKit](https://devkit.yaci.xyz) for the devnet test.

```bash
just build                       # on-chain first, so the blueprint exists
just test                        # 74 Aiken checks, then the off-chain tests
```

End to end on a local devnet with real Conway governance (register a DRep, propose two actions, launch, two deposits, vote and claim, a rejected re-vote and a rejected vote-less claim, close with refunds):

```bash
just -f devnet/Justfile dev      # leave running
cd off-chain && CARDANO_INIT_REQUIRE_DEVNET=1 npx vitest run src/scriven.integration.test.ts
```

The web app:

```bash
cd frontend
cp .env.example .env.local       # indexer URL and key
pnpm install && pnpm dev
```

The app reads chain data through a small server proxy ([`frontend/api/bf.ts`](frontend/api/bf.ts)) in the Blockfrost API shape, so the indexer key never reaches the browser and only the paths the app uses pass. Blockfrost's hosted API is shutting down, so the live deployment points `INDEXER_URL` at Demeter's Blockfrost-compatible endpoint; any Blockfrost-shaped indexer works. Transactions are signed and submitted by the user's CIP-30 wallet. Deploy on Vercel with Root Directory `frontend`.

## Threat model and known limits

- **Self-proposed actions.** A DRep can propose Info actions and vote on them to collect pay. Each proposal locks `govActionDeposit` (100,000 ADA on mainnet) for its lifetime, and pay per period is capped by the library's period limit, so funders should size `per_vote` and the cap with that in mind.
- **Vote quality is not judged.** Scriven pays for showing up, not for how the DRep votes; silence is what costs actions today.
- **Re-votes.** CIP-1694 lets a DRep vote again on the same action. Paid actions are remembered for twice the longest time an action can still receive votes, so a re-vote is never paid twice.
- **Frozen rules.** The admin script approves only Launch and a refunding Close; the library's `UpdatePermissions` can never pass, so `vote_gate` cannot be removed.
- **Always closable.** The admin's stake credential can never be deregistered, and Close does not read Settings.
- **Single vault UTxO.** One claim per block, which is plenty for one DRep.
- **Reference scripts.** The vault's scripts are published once as reference scripts at an unspendable address so every later transaction stays small; that min-UTxO ADA is spent for good.
- **Pre-release.** The ContractsLibrary smart wallet is v0.x and unaudited, and so is Scriven.

## Layout

```
on-chain/     Aiken: vote_gate, funder_ledger, scriven_admin, and their tests
off-chain/    TypeScript (Mesh 2): script derivation, chain reads, transaction builders, devnet e2e
frontend/     Vite + React web app and the Vercel indexer proxy
spec/         Protocol specification
devnet/       Yaci DevKit local chain
blueprint/    CIP-57 blueprint shared by on-chain and off-chain
```

Built by Austin Chris for the Cardano DevX Hackathon.
