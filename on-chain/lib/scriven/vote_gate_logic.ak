//// Scriven — `vote_gate`, a stateful spender withdraw-0 script for the
//// contracts-library smart wallet.
////
//// The wallet may pay out only in a transaction that carries its DRep's own
//// Conway vote, and at most once per governance action. CIP-1694 lets a DRep
//// vote again on the same action (the later vote replaces the earlier one), so
//// the script keeps the list of actions it has already paid for in its own
//// `Data` in the wallet datum's `spenders` map, and refuses to pay twice.
////
//// Entries are pruned only once the action they record can no longer receive
//// votes: an action can be voted on for at most `(govActionLifetime + 1)`
//// epochs after it was submitted, and the payment that recorded it happened
//// after submission, so keeping each entry for `retention_ms` past its
//// `paid_at` covers every possible re-vote. `retention_ms` is set to twice that
//// bound so a later governance change that lengthens the lifetime stays safe.

use aiken/collection/list
use aiken/collection/pairs
use aiken/crypto.{ScriptHash}
use aiken/interval.{Finite}
use cardano/address.{Credential}
use cardano/assets.{AssetName, Lovelace}
use cardano/governance.{
  Abstain, DelegateRepresentative, GovernanceActionId, No, Vote, Yes,
}
use cardano/transaction.{Transaction}
use contracts_library/smart_wallet/checks.{sum_at_credential}
use contracts_library/smart_wallet/withdrawal

/// Compile-time configuration of one Scriven vault's vote gate.
pub type VoteGateConfig {
  /// The DRep's voting credential (key or script).
  drep: Credential,
  /// Whether an `Abstain` vote earns pay. `No` and `Yes` always do.
  pay_abstain: Bool,
  /// Maximum lovelace paid per newly paid governance action.
  per_vote: Lovelace,
  /// How long (ms) a paid action is remembered. Must be at least
  /// `(govActionLifetime + 1) × epoch_length_ms`; Scriven uses twice that.
  retention_ms: Int,
  /// Maximum number of remembered actions (bounds the datum size).
  max_paid: Int,
  /// Pay window `[term_start, term_end)`, POSIX ms.
  term_start: Int,
  term_end: Int,
}

/// One paid governance action and the time it was paid (the paying
/// transaction's validity upper bound).
pub type PaidAction {
  action: GovernanceActionId,
  paid_at: Int,
}

/// The script's own mutable state in the wallet datum.
pub type VoteGateState {
  paid: List<PaidAction>,
}

/// The configuration is usable.
pub fn config_valid(config: VoteGateConfig) -> Bool {
  and {
    config.per_vote > 0,
    config.retention_ms > 0,
    config.max_paid > 0,
    config.term_start < config.term_end,
  }
}

/// A new wallet starts with nothing paid.
pub fn initial_state_valid(data: Data) -> Bool {
  expect state: VoteGateState = data
  state.paid == []
}

/// Whether a vote earns pay under this configuration.
pub fn vote_eligible(vote: Vote, pay_abstain: Bool) -> Bool {
  when vote is {
    Yes -> True
    No -> True
    Abstain -> pay_abstain
  }
}

/// Entries still inside their retention window at time `now`. Order preserved.
pub fn prune(
  paid: List<PaidAction>,
  now: Int,
  retention_ms: Int,
) -> List<PaidAction> {
  list.filter(paid, fn(entry) { entry.paid_at + retention_ms > now })
}

/// The governance actions this transaction votes on as `drep` that earn pay and
/// are not already in `kept`, in the order the ledger lists them. `None` when
/// the DRep casts no vote in this transaction.
pub fn fresh_actions(
  self: Transaction,
  drep: Credential,
  pay_abstain: Bool,
  kept: List<PaidAction>,
) -> Option<List<GovernanceActionId>> {
  when pairs.get_first(self.votes, DelegateRepresentative(drep)) is {
    None -> None
    Some(mine) ->
      Some(
        list.filter_map(
          mine,
          fn(pair) {
            let Pair(action, vote) = pair
            if vote_eligible(vote, pay_abstain) && !list.any(
              kept,
              fn(entry) { entry.action == action },
            ) {
              Some(action)
            } else {
              None
            }
          },
        ),
      )
  }
}

/// Validate one wallet `Spend` (see the module documentation and
/// `spec/vote_gate.md`).
///
/// > [!WARNING]
/// > Both validity bounds must be **finite**, `wallet` must be a `Script`
/// > credential, and the transaction must carry the NFT-bearing wallet input
/// > **and** output whose `spenders` map lists `own_hash` with a
/// > `VoteGateState`; otherwise the transaction **fails**.
pub fn validate_withdraw(
  self: Transaction,
  wallet: Credential,
  wallet_token_name: AssetName,
  own_hash: ScriptHash,
  config: VoteGateConfig,
) -> Bool {
  expect Finite(lower) = self.validity_range.lower_bound.bound_type
  expect Finite(upper) = self.validity_range.upper_bound.bound_type
  expect current: VoteGateState = withdrawal.own_withdrawal_data_in(
    self,
    wallet,
    wallet_token_name,
    own_hash,
  )
  expect next: VoteGateState = withdrawal.own_withdrawal_data(
    self,
    wallet,
    wallet_token_name,
    own_hash,
  )
  let within_term = and {
    lower >= config.term_start,
    if self.validity_range.upper_bound.is_inclusive {
      upper < config.term_end
    } else {
      upper <= config.term_end
    },
  }
  let kept = prune(current.paid, lower, config.retention_ms)
  expect Some(fresh) = fresh_actions(
    self,
    config.drep,
    config.pay_abstain,
    kept,
  )
  let expected = list.concat(
    kept,
    list.map(fresh, fn(action) { PaidAction { action, paid_at: upper } }),
  )
  and {
    config_valid(config),
    within_term,
    fresh != [],
    next.paid == expected,
    list.length(expected) <= config.max_paid,
    net_outflow(self, wallet, wallet_token_name) <= config.per_vote * list.length(
      fresh,
    ),
  }
}

/// Net lovelace outflow at the wallet: summed input value minus summed output
/// value across NFT-bearing UTxOs at `wallet` — the same definition the
/// library's `lovelace_spending_period_limit` uses.
pub fn net_outflow(
  self: Transaction,
  wallet: Credential,
  wallet_token_name: AssetName,
) -> Lovelace {
  let input = sum_at_credential(
    list.map(self.inputs, fn(input) { input.output }),
    wallet,
    wallet_token_name,
  )
  let output = sum_at_credential(self.outputs, wallet, wallet_token_name)
  assets.lovelace_of(input) - assets.lovelace_of(output)
}
