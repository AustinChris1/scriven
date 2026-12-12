# Scriven

**A DRep is paid only in the transaction that carries their own vote, once per governance action, and funders get the rest back pro rata.**

Live on preprod: **https://scriven-tau.vercel.app** · Pitch and business model: [docs/scriven-pitch.pdf](docs/scriven-pitch.pdf)

Scriven is a [ContractsLibrary](https://github.com/input-output-hk/contracts-library) smart wallet with four new Aiken scripts. Funders lock ADA in a vault for one DRep. The DRep can take `per_vote` from the vault only in a transaction whose Conway `votes` field contains that DRep's own vote, at most once per action. After the term, anyone can close the vault and every funder is refunded their share of what is left.

The mark is one unbroken signature stroke ending in a seal: signed once, paid once.

## Team

| Member | Role |
|---|---|
| Austin Chris ([AustinChris1](https://github.com/AustinChris1)) | Protocol design, validators, off-chain, web app |

## Why

A treasury withdrawal needs Yes from 67% of active DRep stake, and an active DRep who stays silent counts against it. Nothing on chain rewards a DRep for showing up. CIP-0149 describes DRep pay as metadata only. Scriven makes the pay conditional on the vote itself, enforced by the ledger and the validators, with no ledger change.

## Screenshots

| Light | Dark |
|---|---|
| ![Landing](docs/screenshots/home-light.jpg) | ![Landing](docs/screenshots/home-dark.jpg) |
| ![A live preprod vault after a vote and claim](docs/screenshots/vault-light.jpg) | ![A live preprod vault after a vote and claim](docs/screenshots/vault-dark.jpg) |
| ![Verify: every script re-derived in the browser and checked on chain](docs/screenshots/verify-light.jpg) | ![Verify](docs/screenshots/verify-dark.jpg) |
| ![Docs with the side menu](docs/screenshots/docs-light.jpg) | ![Docs](docs/screenshots/docs-dark.jpg) |

## Business model

A vault can compile in a protocol fee (2% on the live app), which the `protocol_fee` script enforces on every payout and never on deposits or refunds. Whoever closes a vault keeps its script stake deposits, which pays for a keeper that closes every vault on time. Revenue scenarios are in the [pitch](docs/scriven-pitch.pdf).

## How a vault lives

| Step | Who | What the chain enforces |
|---|---|---|
| Launch | DRep | Rules are compiled into the scripts; the admin approves no permission change, so they are frozen. |
| Fund | Anyone | Deposits only before `term_start`; each is credited to the address that signs. |
| Vote and claim | DRep | One transaction: a Conway vote plus a payout of at most `per_vote` for each action not yet paid, less the protocol fee if the vault has one. |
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
| [`protocol_fee`](on-chain/lib/scriven/protocol_fee_logic.ak): optional spender, a fixed share (2% on the live app) of every payout goes to the Scriven treasury | New |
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

### Deployed scripts

Every Scriven script is parameterised by its vault, so each vault has its own hashes. These are the preprod vault above:

| Script | Source | Role | Hash / policy ID | Address | Reference UTxO |
|---|---|---|---|---|---|
| `scriven_admin` | New | withdraw-0 stake script | `23c4974a69a3ce26ec4ec0abc58a0c299943b4bed6b4ae4eeeec0064` | `stake_test17q3uf962dx3uufhvfmq2h3v2ps5ejsa5hmttftjwamkqqeqd8unra` | 3d0c8c55…#2 |
| `vote_gate` | New | withdraw-0 stake script | `dfb5aa256b841d6a7d41235cbd090c40979d2c1750017e10a566114e` | `stake_test17r0mt239dwzp66nagy34e0gfp3qf08fvzagqzlss54npznse9sjm5` | 3d0c8c55…#0 |
| `funder_ledger` | New | withdraw-0 stake script | `869f358891b56e845fdb50221a37030dd94fb564281be4db7ca05320` | `stake_test17zrf7dvgjx6kapzlmdgzyx3hqvxajna4vs5phexm0js9xgqfcvhrc` | 895bcd3e…#1 |
| Smart wallet | ContractsLibrary | payment script and NFT policy ID | `f65b4f99815e1e5421a857a319eb868a2fe863c0b6a1a5193bd1eff1` | `addr_test1wrm9knues90pu4pp4pt6xx0ts69zl6rrczm2rfge80g7lug6n0yxy` | 895bcd3e…#0 |
| Settings | ContractsLibrary | policy ID | `b0d89d6837c746abfd4a16186c85fdb21409b0010c3dfa71e722659d` | `addr_test1wzcd38tgxlr5d2lafgtpsmy9lkepgzdsqyxrm7n3uu3xt8gp875t0` | inline |
| `lovelace_spending_period_limit` | ContractsLibrary | withdraw-0 stake script | `9c32743fdb41eb571dc8108a3359f5fe459655caa0e61eadf7cbb971` | `stake_test17zwryaplmdq7k4caeqgg5v6e7hlyt9j4e2swv84d7l9mjug94ypeh` | 3d0c8c55…#1 |
| `fee_cap` | ContractsLibrary | withdraw-0 stake script | `e6c10718d73182fcec40d74119ab4597fbe09ffa4b56988f40ed902f` | `stake_test17rnvzpcc6ucc9l8vgrt5zxdtgktlhcyllf94dxy0grkeqtclj0v2p` | 3d0c8c55…#3 |

Vault NFT unit: `f65b4f99815e1e5421a857a319eb868a2fe863c0b6a1a5193bd1eff17363726976656e`

Every vault is listed from the chain: launch step 2 carries the vault's public deployment record under metadata label `7741`, and the app's Verify tab re-derives every script hash from it and checks the live vault against it.

## Run it

Requirements: [Aiken](https://aiken-lang.org) v1.1.24, Node 22+, pnpm, [just](https://github.com/casey/just), and [Yaci DevKit](https://devkit.yaci.xyz) for the devnet test.

```bash
just build                       # on-chain first, so the blueprint exists
just test                        # 83 Aiken checks, then the off-chain tests
```

Check any preprod vault from the terminal, no key needed:

```bash
cd off-chain && npm install
export CARDANO_NETWORK=preprod BLOCKFROST_PROJECT_ID=https://scriven-tau.vercel.app/api/bf
npx tsx src/cli.ts vaults                      # every vault, its balance and paid actions
npx tsx src/cli.ts verify <launch tx hash>     # the same checks as the Verify tab
```

Anyone can be the keeper. With a throwaway `MNEMONIC` in `off-chain/.env.local`, the CLI closes ended vaults and the closer keeps their script stake deposits:

```bash
npx tsx src/cli.ts keeper --dry-run            # vaults whose term ended and are still open
npx tsx src/cli.ts keeper                      # close them all, refunding every funder pro rata
npx tsx src/cli.ts close <launch tx hash>      # close one
```

Funders who connect a wallet on the Cheque book see every vault holding their deposit, their share, and what Close would refund them now, computed with the same shares `scriven_admin` enforces.

`just test` also starts a throwaway Yaci devnet and runs the Scriven end-to-end test on it with real Conway governance: register a DRep, propose three actions, launch a vault with a 2% protocol fee, two deposits, a rejected claim that skips the fee, vote and claim with the fee paid to the treasury, then a rejected re-vote, a rejected vote-less claim and a rejected payout over the period cap, and finally a close with exact pro-rata refunds. Against a devnet you keep running:

```bash
just -f devnet/Justfile dev      # leave running
just e2e
```

The web app, against preprod, with your own provider key:

```bash
cp frontend/.env.example frontend/.env.local   # set INDEXER_URL and INDEXER_KEY
just frontend                                  # http://localhost:5173
```

The app reads chain data through a small server proxy ([`frontend/api/bf.ts`](frontend/api/bf.ts)) in the Blockfrost API shape, so the indexer key never reaches the browser and only the paths the app uses pass. Blockfrost's hosted API is shutting down, so the live deployment points `INDEXER_URL` at Demeter's Blockfrost-compatible endpoint; any Blockfrost-shaped indexer works. Transactions are signed and submitted by the user's CIP-30 wallet. Deploy on Vercel with Root Directory `frontend`.

## Threat model and known limits

- **Self-proposed actions.** A DRep can propose Info actions and vote on them to collect pay. Each proposal locks `govActionDeposit` (100,000 ADA on mainnet) for its lifetime, and pay per period is capped by the library's period limit, so funders should size `per_vote` and the cap with that in mind.
- **Vote quality is not judged.** Scriven pays for showing up, not for how the DRep votes; silence is what costs actions today.
- **Re-votes.** CIP-1694 lets a DRep vote again on the same action. Paid actions are remembered for at least 70 days, twice the longest time a mainnet action can still receive votes, and `vote_gate` refuses to register a vault with a shorter memory, so a re-vote is never paid twice.
- **Hostile terms.** The deployment record is public but anyone can publish one. The scripts refuse a memory under 70 days, a smallest refund above 2 ADA and a close fee cap above 3 ADA, so a vault cannot be set up to repay actions or to turn refunds into dust; Verify shows every term and flags any record outside these limits. Vaults launched before these checks (record version 1, including vault 1 below) keep their original scripts, frozen in `blueprint/legacy-v1.json`.
- **Hidden outflows.** Claims and Close both run the library's `no_hidden_outflows`: no proposal, treasury donation or deposit-taking certificate can ride along.
- **Frozen rules.** The admin script approves only Launch and a refunding Close; the library's `UpdatePermissions` can never pass, so `vote_gate` cannot be removed.
- **Always closable.** The admin's stake credential can never be deregistered, and Close does not read Settings.
- **Single vault UTxO.** One claim per block, which is plenty for one DRep.
- **Protocol fee.** Compiled in at launch like every other rule, capped at 10% by the validator, and charged only on payouts, never on deposits or refunds. It counts every output at the treasury address, so the treasury must never be the payee.
- **Reference scripts.** The vault's scripts are published once as reference scripts at an unspendable address so every later transaction stays small; that min-UTxO ADA (about 101 ADA for a vault with the protocol fee, measured on preprod) is spent for good. A full launch costs about 118 ADA plus the opening deposit; the delegated scripts' stake deposits return to whoever closes.
- **Pre-release.** The ContractsLibrary smart wallet is v0.x and unaudited, and so is Scriven.

## Layout

```
on-chain/     Aiken: vote_gate, funder_ledger, scriven_admin, protocol_fee, and their tests
off-chain/    TypeScript (Mesh 2): script derivation, chain reads, transaction builders, devnet e2e
frontend/     Vite + React web app and the Vercel indexer proxy
spec/         Protocol specification
docs/         Pitch deck (PDF and its HTML source)
devnet/       Yaci DevKit local chain
blueprint/    CIP-57 blueprint shared by on-chain and off-chain
```

Built by Austin Chris for the Cardano DevX Hackathon.
