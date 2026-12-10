# Scriven protocol

## Overview

A Scriven **vault** is a contracts-library **smart wallet** that pays one
**DRep** only in a transaction that carries that DRep's own Conway vote, at most
once per governance action, and refunds its **funders** pro rata when its term
ends.

Funders lock ADA in the vault before the term starts. During the term, each
time the DRep votes on a governance action that it has not been paid for yet,
it can take up to `per_vote` lovelace from the vault **in the same transaction
as the vote**. After the term, anyone can close the vault. Closing it pays
every funder their share of what is left and returns the scripts' stake
deposits to whoever submitted the close.

Why it is needed: a treasury withdrawal needs Yes from 67 % of active DRep
stake, and an active DRep that does not vote counts against it. Nothing
on-chain rewards a DRep for showing up. CIP-0149 proposes DRep pay as
metadata only. Scriven makes pay conditional on the vote itself, enforced by
the ledger and the validators, and changes no ledger rule.

## Actors

| Actor | Role |
|---|---|
| DRep | Launches the vault (its first funder), votes, and claims pay with each vote. Its payment key is the vault's only Settings member. |
| Funder | Deposits ADA before `term_start`; refunded pro rata at Close. |
| Keeper | Anyone who submits the Close after `term_end`; keeps the four script stake deposits as a reward. |

## Assets

- **Wallet NFT**: one token named `wallet_token_name` under the smart wallet's
  own policy (the wallet is a multivalidator: policy id = payment hash). It
  identifies the single vault UTxO.
- **Settings NFT**: the contracts-library Settings instance holding the
  wallet's `WalletConfig { members: [DRep payment key], threshold: 1 }`.
- **Vault funds**: lovelace only (deposits may not add other assets).

## Components

| Component | Source | Role |
|---|---|---|
| `smart_wallet` | contracts-library, unchanged | The vault. Spend needs the M-of-N floor (the DRep's signature) and every delegated spender; Deposit needs every depositor; Close needs `admin`. |
| `settings` | contracts-library, unchanged | Holds the `WalletConfig` read by Spend. |
| `lovelace_spending_period_limit` | contracts-library, unchanged | Caps pay per period (`max_spend` per `interval`). |
| `fee_cap` | contracts-library, unchanged | Caps the fee of every payout. |
| `no_hidden_outflows` | contracts-library function | Used by `scriven_admin` at Close and by `vote_gate` on every claim. |
| `vote_gate` | **Scriven** | Spender: pay only with the DRep's vote, once per action. |
| `funder_ledger` | **Scriven** | Depositor: who funded and how much. |
| `scriven_admin` | **Scriven** | The wallet's admin: launch once, close with refunds, nothing else. |
| `protocol_fee` | **Scriven**, optional | Spender: a fixed share of every payout goes to the protocol treasury. |

Parameter cycle: the wallet's hash depends on its `admin`, and `vote_gate` and
`funder_ledger` take the wallet's credential, so they are derived in that
order: settings → admin → wallet → delegated scripts. `scriven_admin` takes
the wallet's seed instead of its hash and recognises the wallet
self-certifyingly (see below).

## Validators

### `vote_gate` (withdraw-0 spender)

Parameters: `wallet: Credential`, `wallet_token_name: AssetName`,
`config: VoteGateConfig { drep, pay_abstain, per_vote, retention_ms, max_paid, term_start, term_end }`.

State (its own `Data` in the wallet datum's `spenders`):
`VoteGateState { paid: List<PaidAction { action: GovernanceActionId, paid_at: Int }> }`.

`publish`: library `reference_publish` (Spender). Registration requires a valid
config (`per_vote > 0`, `retention_ms >= min_retention_ms`, `max_paid > 0`,
`term_start < term_end`) and `paid = []`. `min_retention_ms` is 70 days: twice
(lifetime 6 + 1) mainnet epochs of 5 days, so no vault can be configured to
forget a paid action while it can still be voted on. Unregistration is accepted only when
the script leaves the wallet (Close).

`withdraw` (every wallet Spend). All must hold:

1. Both validity bounds are finite; `lower >= term_start`; the upper bound is
   before `term_end`.
2. `current` = own state in the wallet **input**; `next` = own state in the
   wallet **output**.
3. `kept` = entries of `current.paid` with `paid_at + retention_ms > lower`, in order.
4. The transaction's `votes` contain an entry for
   `DelegateRepresentative(drep)`; otherwise the transaction fails.
5. `fresh` = the actions that voter votes on, in ledger order, whose vote is
   `Yes` or `No` (or `Abstain` when `pay_abstain`) and that are not in `kept`;
   `fresh` is not empty.
6. `next.paid == kept ++ [PaidAction { action, paid_at: upper } | action ∈ fresh]`
   and its length is at most `max_paid`.
7. Net lovelace outflow of the NFT-bearing wallet UTxOs
   `<= per_vote × length(fresh)`.
8. `no_hidden_outflows` (library): no proposal procedures, no treasury
   donation, no deposit-taking certificate in the claim.
9. The config is valid (as at registration).

Why pruning is safe: an action can receive votes for at most
`(govActionLifetime + 1)` epochs after it is proposed, and it was proposed
before it was paid (`paid_at` = the paying transaction's upper bound). Keeping
each entry for `retention_ms ≥ (govActionLifetime + 1) × epoch` past `paid_at`
covers every possible re-vote. Scriven sets `retention_ms` to **twice** that, so
a later governance change that lengthens the lifetime stays safe.

### `funder_ledger` (withdraw-0 depositor)

Parameters: `wallet`, `wallet_token_name`,
`config: FunderLedgerConfig { funding_end, min_deposit, max_funders }`
(`funding_end = term_start`).

State (its own `Data` in `depositors`):
`FunderLedger { funders: List<Funder { address: Address, amount: Int }> }`.

`publish`: `reference_publish` (Depositor). Registration (at the wallet's
Mint) requires exactly one funder, credited with exactly the new wallet's
lovelace, whose address has a key payment credential that signed.

`withdraw` (every Deposit). All must hold:

1. Finite upper bound before `funding_end`.
2. `delta` = wallet output lovelace − wallet input lovelace `>= min_deposit`.
3. Non-ADA value unchanged.
4. `next` is `current` with exactly one funder credited by exactly `delta`
   (an existing entry grows, or one entry is appended), and that funder's key
   signed.
5. Addresses are unique and there are at most `max_funders`.

### `scriven_admin` (the wallet's `admin`, withdraw-0)

Parameters: `seed_utxo` (the wallet's seed), `wallet_token_name`,
`config: AdminConfig { term_end, max_close_fee, min_payout }`, valid only with
`0 < max_close_fee <= 3 ADA` and `0 < min_payout <= 2 ADA`, so a vault cannot be
configured to make its refunds dust.

`publish`: accepts registration only (library `accept_registration`), so its
credential can never be deregistered to block a Close.

`withdraw`: a **wallet-like** input is a script-locked UTxO holding exactly one
`wallet_token_name` token under its own payment hash. With no wallet-like
input: **Launch**. With exactly one: **Close**. With more: reject.

| Case | Must hold |
|---|---|
| Launch | `seed_utxo` is spent; exactly one token named `wallet_token_name` is minted (quantity 1) across all policies. |
| Close | `lower >= term_end`; the wallet NFT is burned (−1); `fee <= max_close_fee`; `no_hidden_outflows`; refunds below. |

Refunds: read the single `depositors` entry as a `FunderLedger`.
`pot = wallet lovelace − fee`, `total = Σ amount`. If `pot < min_payout`, no
constraint. Otherwise every funder other than the first largest whose
`share = floor(pot × amount / total)` reaches `min_payout` receives at least
`share` at their address (summed over outputs); the largest funder receives at
least `pot − Σ those shares` (rounding and dust).

Every other use is rejected. The library's `UpdatePermissions` keeps the NFT,
so it never passes: `vote_gate` can never be removed.

### `protocol_fee` (withdraw-0 spender, optional)

Parameters: `wallet`, `wallet_token_name`,
`config: ProtocolFeeConfig { fee_bps, treasury: Address }`.

State: a constant marker in `spenders`; the library's stateless helpers
reject any rewrite of it.

`publish`: `reference_publish` (Spender). Registration requires
`0 < fee_bps <= 1000` (at most 10%).

`withdraw` (every wallet Spend): lovelace paid to outputs at exactly
`treasury` (payment and stake credential) `>= floor(outflow × fee_bps / 10000)`,
where `outflow` is the same net wallet outflow `vote_gate` measures. The fee
comes out of the payout, so the DRep receives `outflow − fee`. When the fee is
below the ledger's minimum UTxO the builder tops the treasury output up to
1 ADA from the DRep's own inputs; the script only checks the lower bound.

A vault launched without a fee simply does not register it, so existing vaults
and their script hashes are unaffected.

## Record versions

The deployment record carries a `version`. Version 2 (current) uses the
validators above. Version 1 records, published before the 70-day memory floor,
the admin's ceilings and the claim's `no_hidden_outflows` check, keep their
original `vote_gate` and `scriven_admin` code, which the off-chain library ships
frozen in `blueprint/legacy-v1.json`, so those vaults still verify, claim and
close. Verify applies the same limits to every vault's terms and flags any
record outside them.

## Transactions

| Transaction | Signed by | Contents |
|---|---|---|
| Launch 1 | DRep | Settings `launchParts` (seed A) with `WalletConfig { [DRep key], 1 }`; register `scriven_admin`. Seed B is kept out of coin selection. |
| Launch 2 | DRep | Admin withdraw-0; register `vote_gate`, period limit, `fee_cap`, `protocol_fee` (if set), `funder_ledger`; mint the wallet NFT spending seed B; vault output with the initial datum and the DRep credited with its lovelace. |
| Deposit | Funder | Library `walletDepositParts` + `funder_ledger` withdraw-0 + the funder's signature + upper bound before `term_start`. |
| Vote and claim | DRep | Conway `vote` part + library `walletSpendParts` (Settings reference input, DRep signature, `vote_gate`, period limit, `fee_cap`, `protocol_fee` withdraw-0s), payout to the DRep, protocol fee to the treasury. |
| Close | Anyone | Library `walletCloseParts` (admin withdraw-0, unregister the delegated scripts, burn) + lower bound at `term_end` + one refund output per funder share; fee fixed in the body. |

## Invariants

1. **No vote, no pay.** Every Spend carries the DRep's own vote.
2. **Once per action.** An action stays recorded as paid until it can no
   longer be voted on.
3. **Bounded pay.** At most `per_vote` per newly paid action, at most
   `max_spend` per period, at most `max_fee` in fees, only during the term.
4. **Frozen rules.** No transaction can change the vault's spenders,
   depositors or admin after launch.
5. **Refunds are owed, not optional.** Close is possible only after
   `term_end` and only if every funder is paid their pro-rata share.
6. **Fair split.** No deposit after `term_start`, so every funder's share is
   computed over the same pool.
7. **Always closable.** No script needed by Close can be deregistered out of
   band, and Close does not read Settings.
8. **Fee on pay only.** The protocol fee is a share of payouts. Deposits and
   Close refunds pay none.

## Known limits

- **Self-proposed actions.** A DRep can propose Info actions and vote on them
  to collect pay. Each proposal locks `govActionDeposit` (1,000 ADA on
  preprod, 100,000 ADA on mainnet) for its lifetime, and pay per period is
  capped by `max_spend`. Funders should size `per_vote` and `max_spend`
  accordingly.
- **Vote quality is not judged.** Scriven pays for showing up, not for how the
  DRep votes. That is the point: silence is what costs actions today.
- **Single vault UTxO.** One claim per block; fine for a DRep voting a few
  times per epoch.
- **Library beta.** The contracts-library smart wallet is pre-release (v0.x)
  and unaudited; so is Scriven.
- **Keeper reward.** The delegated scripts' stake deposits (4 or 5 ×
  `keyDeposit`) go to whoever submits the Close.
- **Treasury outputs count once.** `protocol_fee` sums every output at the
  treasury address, so a treasury must not also be the payee; otherwise the
  payout itself satisfies the fee check.
- **Funders verify before funding.** The deployment record is public;
  `verifyVault` re-derives every script hash and checks it against the chain.
