//// Security tests for `vote_gate`; each rejection changes one thing from a passing tx.

use aiken/interval.{Finite, Interval, IntervalBound, PositiveInfinity}
use cardano/address.{Credential, Script, VerificationKey, from_script}
use cardano/assets
use cardano/certificate.{RegisterCredential}
use cardano/governance.{
  Abstain, DelegateRepresentative, GovernanceActionId, NicePoll, No,
  ProposalProcedure, Vote, Voter, Yes,
}
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Transaction, placeholder,
}
use contracts_library/smart_wallet/types.{WalletDatum}
use scriven/vote_gate_logic.{
  PaidAction, VoteGateConfig, VoteGateState, config_valid, initial_state_valid,
  min_retention_ms, prune, validate_withdraw,
}

// ------------------------------------------------------------------ fixtures

const wallet_hash: ByteArray =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const gate_hash: ByteArray =
  #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

const drep_key: ByteArray =
  #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccc"

const other_drep_key: ByteArray =
  #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddd"

const token_name: ByteArray = "scriven"

const ada: Int = 1_000_000

const per_vote: Int = 10_000_000

const retention: Int = min_retention_ms

const term_start: Int = 1_000

const term_end: Int = 100_000_000

/// A typical validity range inside the term.
const lower: Int = 50_000_000

const upper: Int = 50_600_000

fn config() -> VoteGateConfig {
  VoteGateConfig {
    drep: VerificationKey(drep_key),
    pay_abstain: False,
    per_vote,
    retention_ms: retention,
    max_paid: 3,
    term_start,
    term_end,
  }
}

fn action(n: Int) -> GovernanceActionId {
  GovernanceActionId {
    transaction: #"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
    proposal_procedure: n,
  }
}

fn paid(n: Int, at: Int) -> PaidAction {
  PaidAction { action: action(n), paid_at: at }
}

fn drep_votes(
  credential: Credential,
  votes: Pairs<GovernanceActionId, Vote>,
) -> Pairs<Voter, Pairs<GovernanceActionId, Vote>> {
  [Pair(DelegateRepresentative(credential), votes)]
}

fn my_votes(
  votes: Pairs<GovernanceActionId, Vote>,
) -> Pairs<Voter, Pairs<GovernanceActionId, Vote>> {
  drep_votes(VerificationKey(drep_key), votes)
}

fn wallet_utxo(lovelace: Int, state: VoteGateState) -> Output {
  let state_data: Data = state
  let datum: Data = WalletDatum {
    spenders: [Pair(gate_hash, state_data)],
    depositors: [],
  }
  Output {
    address: from_script(wallet_hash),
    value: assets.from_lovelace(lovelace)
      |> assets.add(wallet_hash, token_name, 1),
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

/// A wallet spend: `before` → `after` lovelace, state `current` → `next`.
fn spend_tx(
  current: List<PaidAction>,
  next: List<PaidAction>,
  before: Int,
  after: Int,
  votes: Pairs<Voter, Pairs<GovernanceActionId, Vote>>,
) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [
      Input {
        output_reference: OutputReference {
          transaction_id: #"0000000000000000000000000000000000000000000000000000000000000000",
          output_index: 0,
        },
        output: wallet_utxo(before, VoteGateState { paid: current }),
      },
    ],
    outputs: [wallet_utxo(after, VoteGateState { paid: next })],
    votes,
    validity_range: interval.between(lower, upper),
  }
}

fn run_with(tx: Transaction, cfg: VoteGateConfig) -> Bool {
  validate_withdraw(tx, Script(wallet_hash), token_name, gate_hash, cfg)
}

fn run(tx: Transaction) -> Bool {
  run_with(tx, config())
}

/// The passing baseline: a Yes vote on a fresh action, paid `per_vote`.
fn happy_tx() -> Transaction {
  spend_tx(
    [],
    [paid(0, upper)],
    100 * ada,
    100 * ada - per_vote,
    my_votes([Pair(action(0), Yes)]),
  )
}

// --------------------------------------------------- 1. happy path (accept)

test t01_yes_vote_on_fresh_action_is_paid() {
  run(happy_tx())
}

test t01_no_vote_is_paid_like_yes() {
  run(
    spend_tx(
      [],
      [paid(0, upper)],
      100 * ada,
      100 * ada - per_vote,
      my_votes([Pair(action(0), No)]),
    ),
  )
}

test t01_two_fresh_actions_pay_twice() {
  run(
    spend_tx(
      [],
      [paid(0, upper), paid(1, upper)],
      100 * ada,
      100 * ada - 2 * per_vote,
      my_votes([Pair(action(0), Yes), Pair(action(1), No)]),
    ),
  )
}

test t01_paying_less_than_per_vote_is_fine() {
  run(
    spend_tx(
      [],
      [paid(0, upper)],
      100 * ada,
      100 * ada - 1,
      my_votes([Pair(action(0), Yes)]),
    ),
  )
}

// ------------------------------------------------------ 2. no vote in the tx

test t02_spend_without_any_vote_rejected() fail {
  run(spend_tx([], [paid(0, upper)], 100 * ada, 100 * ada - per_vote, []))
}

// -------------------------------------------------- 3. someone else's vote

test t03_vote_by_another_drep_rejected() fail {
  run(
    spend_tx(
      [],
      [paid(0, upper)],
      100 * ada,
      100 * ada - per_vote,
      drep_votes(VerificationKey(other_drep_key), [Pair(action(0), Yes)]),
    ),
  )
}

test t03_same_hash_as_script_credential_rejected() fail {
  // The DRep's key hash, but as a script credential: a different voter.
  run(
    spend_tx(
      [],
      [paid(0, upper)],
      100 * ada,
      100 * ada - per_vote,
      drep_votes(Script(drep_key), [Pair(action(0), Yes)]),
    ),
  )
}

// ------------------------------------------------------------- 4. Abstain

test t04_abstain_rejected_by_default() fail {
  run(
    spend_tx(
      [],
      [paid(0, upper)],
      100 * ada,
      100 * ada - per_vote,
      my_votes([Pair(action(0), Abstain)]),
    ),
  )
}

test t04_abstain_paid_when_enabled() {
  run_with(
    spend_tx(
      [],
      [paid(0, upper)],
      100 * ada,
      100 * ada - per_vote,
      my_votes([Pair(action(0), Abstain)]),
    ),
    VoteGateConfig { ..config(), pay_abstain: True },
  )
}

test t04_abstain_not_counted_toward_pay() fail {
  // Yes on one action plus Abstain on another: only one action earns pay.
  run(
    spend_tx(
      [],
      [paid(0, upper), paid(1, upper)],
      100 * ada,
      100 * ada - 2 * per_vote,
      my_votes([Pair(action(0), Yes), Pair(action(1), Abstain)]),
    ),
  )
}

// ---------------------------------------------- 5. re-vote on a paid action

test t05_revote_on_paid_action_rejected() fail {
  let earlier = paid(0, lower - 10)
  run(
    spend_tx(
      [earlier],
      [earlier, paid(0, upper)],
      100 * ada,
      100 * ada - per_vote,
      my_votes([Pair(action(0), No)]),
    ),
  )
}

test t05_revote_cannot_ride_along_a_fresh_vote() fail {
  // One fresh action plus a re-vote: pay for two is rejected.
  let earlier = paid(0, lower - 10)
  run(
    spend_tx(
      [earlier],
      [earlier, paid(1, upper)],
      100 * ada,
      100 * ada - 2 * per_vote,
      my_votes([Pair(action(0), No), Pair(action(1), Yes)]),
    ),
  )
}

test t05_revote_alongside_fresh_vote_pays_only_fresh() {
  let earlier = paid(0, lower - 10)
  run(
    spend_tx(
      [earlier],
      [earlier, paid(1, upper)],
      100 * ada,
      100 * ada - per_vote,
      my_votes([Pair(action(0), No), Pair(action(1), Yes)]),
    ),
  )
}

// --------------------------------------- 6. paid again only after retention

test t06_repay_after_retention_expired() {
  let expired = paid(0, lower - retention)
  run(
    spend_tx(
      [expired],
      [paid(0, upper)],
      100 * ada,
      100 * ada - per_vote,
      my_votes([Pair(action(0), Yes)]),
    ),
  )
}

test t06_repay_one_ms_before_expiry_rejected() fail {
  let live = paid(0, lower - retention + 1)
  run(
    spend_tx(
      [live],
      [live, paid(0, upper)],
      100 * ada,
      100 * ada - per_vote,
      my_votes([Pair(action(0), Yes)]),
    ),
  )
}

test t06_prune_keeps_order_and_live_entries() {
  prune([paid(0, 10), paid(1, 500), paid(2, 20), paid(3, 900)], 1_000, 600) == [
    paid(1, 500),
    paid(3, 900),
  ]
}

// ------------------------------------------------------- 7. overpayment

test t07_payout_above_per_vote_rejected() fail {
  run(
    spend_tx(
      [],
      [paid(0, upper)],
      100 * ada,
      100 * ada - per_vote - 1,
      my_votes([Pair(action(0), Yes)]),
    ),
  )
}

test t07_payout_above_two_votes_rejected() fail {
  run(
    spend_tx(
      [],
      [paid(0, upper), paid(1, upper)],
      100 * ada,
      100 * ada - 2 * per_vote - 1,
      my_votes([Pair(action(0), Yes), Pair(action(1), No)]),
    ),
  )
}

// ------------------------------------------------------ 8. tampered state

test t08_next_state_drops_new_entry_rejected() fail {
  run(
    spend_tx(
      [],
      [],
      100 * ada,
      100 * ada - per_vote,
      my_votes([Pair(action(0), Yes)]),
    ),
  )
}

test t08_wrong_paid_at_rejected() fail {
  run(
    spend_tx(
      [],
      [paid(0, upper - 1)],
      100 * ada,
      100 * ada - per_vote,
      my_votes([Pair(action(0), Yes)]),
    ),
  )
}

test t08_dropping_a_live_entry_rejected() fail {
  // Erasing the record of a live paid action would allow paying it again.
  let live = paid(0, lower - 10)
  run(
    spend_tx(
      [live],
      [paid(1, upper)],
      100 * ada,
      100 * ada - per_vote,
      my_votes([Pair(action(1), Yes)]),
    ),
  )
}

test t08_keeping_an_expired_entry_rejected() fail {
  // The next state must be exactly kept ++ fresh, with no stale entries.
  let expired = paid(0, lower - retention)
  run(
    spend_tx(
      [expired],
      [expired, paid(1, upper)],
      100 * ada,
      100 * ada - per_vote,
      my_votes([Pair(action(1), Yes)]),
    ),
  )
}

test t08_reordered_entries_rejected() fail {
  run(
    spend_tx(
      [],
      [paid(1, upper), paid(0, upper)],
      100 * ada,
      100 * ada - 2 * per_vote,
      my_votes([Pair(action(0), Yes), Pair(action(1), Yes)]),
    ),
  )
}

// --------------------------------------------------------- 9. list full

test t09_exceeding_max_paid_rejected() fail {
  let live = [paid(10, lower - 3), paid(11, lower - 2), paid(12, lower - 1)]
  run(
    spend_tx(
      live,
      [
        paid(10, lower - 3),
        paid(11, lower - 2),
        paid(12, lower - 1),
        paid(0, upper),
      ],
      100 * ada,
      100 * ada - per_vote,
      my_votes([Pair(action(0), Yes)]),
    ),
  )
}

test t09_room_frees_up_once_entries_expire() {
  let live = [
    paid(10, lower - retention),
    paid(11, lower - 2),
    paid(12, lower - 1),
  ]
  run(
    spend_tx(
      live,
      [paid(11, lower - 2), paid(12, lower - 1), paid(0, upper)],
      100 * ada,
      100 * ada - per_vote,
      my_votes([Pair(action(0), Yes)]),
    ),
  )
}

// ---------------------------------------------------- 10. outside the term

test t10_before_term_start_rejected() fail {
  run_with(happy_tx(), VoteGateConfig { ..config(), term_start: lower + 1 })
}

test t10_at_term_end_rejected() fail {
  // Inclusive upper bound equal to term_end is outside [term_start, term_end).
  run_with(happy_tx(), VoteGateConfig { ..config(), term_end: upper })
}

test t10_infinite_upper_bound_rejected() fail {
  let tx = happy_tx()
  run(
    Transaction {
      ..tx,
      validity_range: Interval {
        lower_bound: IntervalBound {
          bound_type: Finite(lower),
          is_inclusive: True,
        },
        upper_bound: IntervalBound {
          bound_type: PositiveInfinity,
          is_inclusive: True,
        },
      },
    },
  )
}

// --------------------------------------------------- publish-time checks

test publish_requires_empty_initial_state() {
  let empty: Data = VoteGateState { paid: [] }
  let prefilled: Data = VoteGateState { paid: [paid(0, 1)] }
  initial_state_valid(empty) && !initial_state_valid(prefilled)
}

test publish_rejects_bad_config() {
  and {
    config_valid(config()),
    !config_valid(VoteGateConfig { ..config(), per_vote: 0 }),
    !config_valid(VoteGateConfig { ..config(), retention_ms: 0 }),
    !config_valid(VoteGateConfig { ..config(), retention_ms: 1 }),
    !config_valid(
      VoteGateConfig { ..config(), retention_ms: min_retention_ms - 1 },
    ),
    !config_valid(VoteGateConfig { ..config(), max_paid: 0 }),
    !config_valid(VoteGateConfig { ..config(), term_end: term_start }),
  }
}

// ----------------------------------------- hostile vaults and hidden outflows

test short_memory_vault_cannot_pay() fail {
  run_with(happy_tx(), VoteGateConfig { ..config(), retention_ms: 1 })
}

test claim_carrying_a_proposal_rejected() fail {
  run(
    Transaction {
      ..happy_tx(),
      proposal_procedures: [
        ProposalProcedure {
          deposit: 100_000 * ada,
          return_address: Script(other_drep_key),
          governance_action: NicePoll,
        },
      ],
    },
  )
}

test claim_with_treasury_donation_rejected() fail {
  run(Transaction { ..happy_tx(), treasury_donation: Some(ada) })
}

test claim_registering_a_stake_credential_rejected() fail {
  run(
    Transaction {
      ..happy_tx(),
      certificates: [
        RegisterCredential {
          credential: VerificationKey(other_drep_key),
          deposit: Never,
        },
      ],
    },
  )
}
