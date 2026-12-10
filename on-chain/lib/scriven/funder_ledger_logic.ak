//// Scriven — `funder_ledger`, a stateful depositor withdraw-0 script for the
//// contracts-library smart wallet.
////
//// Records who funded the vault and how much, so `scriven_admin` can refund
//// every funder pro rata when the vault closes. Deposits are accepted only
//// before `funding_end` (the start of the DRep's pay term), so all money is in
//// before any is paid out and the pro-rata split is fair.

use aiken/collection/list
use aiken/crypto.{ScriptHash, VerificationKeyHash}
use aiken/interval.{Finite}
use cardano/address.{Address, Credential, VerificationKey}
use cardano/assets.{AssetName, Lovelace}
use cardano/transaction.{Output, Transaction}
use contracts_library/smart_wallet/checks.{sum_at_credential}
use contracts_library/smart_wallet/withdrawal

/// Compile-time configuration.
pub type FunderLedgerConfig {
  /// Deposits must confirm before this time (POSIX ms); equals the vote
  /// gate's `term_start`.
  funding_end: Int,
  /// Smallest accepted deposit, in lovelace.
  min_deposit: Lovelace,
  /// Largest number of distinct funders (bounds the datum and the Close).
  max_funders: Int,
}

/// One funder: where their refund goes and how much they put in.
pub type Funder {
  address: Address,
  amount: Lovelace,
}

/// The script's own mutable state in the wallet datum's `depositors` map.
pub type FunderLedger {
  funders: List<Funder>,
}

/// The configuration is usable.
pub fn config_valid(config: FunderLedgerConfig) -> Bool {
  config.min_deposit > 0 && config.max_funders > 0
}

/// Whether `address` has a key payment credential that signed the transaction.
pub fn signed_by(
  address: Address,
  extra_signatories: List<VerificationKeyHash>,
) -> Bool {
  when address.payment_credential is {
    VerificationKey(key) -> list.has(extra_signatories, key)
    _ -> False
  }
}

/// No two funders share an address, so one refund output can never be counted
/// for two funders.
pub fn addresses_unique(funders: List<Funder>) -> Bool {
  when funders is {
    [] -> True
    [funder, ..rest] ->
      !list.any(rest, fn(other) { other.address == funder.address }) && addresses_unique(
        rest,
      )
  }
}

/// Lovelace held by the NFT-bearing wallet UTxOs among `outputs`.
fn wallet_lovelace(
  outputs: List<Output>,
  wallet: Credential,
  wallet_token_name: AssetName,
) -> Lovelace {
  assets.lovelace_of(sum_at_credential(outputs, wallet, wallet_token_name))
}

/// Registration (at the wallet's Mint): the ledger starts with exactly one
/// funder — the deployer, whose key signed — credited with everything the new
/// wallet holds. So every vault has at least one funder at Close.
pub fn initial_state_valid(
  self: Transaction,
  wallet: Credential,
  wallet_token_name: AssetName,
  data: Data,
) -> Bool {
  expect ledger: FunderLedger = data
  when ledger.funders is {
    [Funder { address, amount }] -> and {
        amount > 0,
        amount == wallet_lovelace(self.outputs, wallet, wallet_token_name),
        signed_by(address, self.extra_signatories),
      }
    _ -> False
  }
}

/// The single funder credited by going from `current` to `next`: either one
/// existing entry grows by exactly `delta` (all others unchanged, same order),
/// or one new entry of exactly `delta` is appended. `None` otherwise.
pub fn credited(
  current: List<Funder>,
  next: List<Funder>,
  delta: Lovelace,
) -> Option<Address> {
  when current is {
    [] ->
      when next is {
        [Funder { address, amount }] ->
          if amount == delta {
            Some(address)
          } else {
            None
          }
        _ -> None
      }
    [c, ..cs] ->
      when next is {
        [] -> None
        [n, ..ns] ->
          if c == n {
            credited(cs, ns, delta)
          } else if c.address == n.address && n.amount == c.amount + delta && cs == ns {
            Some(c.address)
          } else {
            None
          }
      }
  }
}

/// Validate one wallet `Deposit`.
///
/// > [!WARNING]
/// > The upper validity bound must be **finite**, and the transaction must
/// > carry the NFT-bearing wallet input **and** output whose `depositors` map
/// > lists `own_hash` with a `FunderLedger`; otherwise it **fails**.
pub fn validate_withdraw(
  self: Transaction,
  wallet: Credential,
  wallet_token_name: AssetName,
  own_hash: ScriptHash,
  config: FunderLedgerConfig,
) -> Bool {
  expect Finite(upper) = self.validity_range.upper_bound.bound_type
  expect current: FunderLedger = withdrawal.own_depositor_data_in(
    self,
    wallet,
    wallet_token_name,
    own_hash,
  )
  expect next: FunderLedger = withdrawal.own_depositor_data(
    self,
    wallet,
    wallet_token_name,
    own_hash,
  )
  let before = sum_at_credential(
    list.map(self.inputs, fn(input) { input.output }),
    wallet,
    wallet_token_name,
  )
  let after = sum_at_credential(self.outputs, wallet, wallet_token_name)
  let delta = assets.lovelace_of(after) - assets.lovelace_of(before)
  let before_funding_end = if self.validity_range.upper_bound.is_inclusive {
    upper < config.funding_end
  } else {
    upper <= config.funding_end
  }
  expect Some(funder) = credited(current.funders, next.funders, delta)
  and {
    config_valid(config),
    before_funding_end,
    delta >= config.min_deposit,
    assets.without_lovelace(before) == assets.without_lovelace(after),
    signed_by(funder, self.extra_signatories),
    addresses_unique(next.funders),
    list.length(next.funders) <= config.max_funders,
  }
}
