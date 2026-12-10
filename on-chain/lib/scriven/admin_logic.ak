//// The wallet's admin: approves only Launch and a pro-rata Close, so the vault's rules are frozen.

use aiken/collection/list
use aiken/interval.{Finite}
use cardano/address.{Address, Script}
use cardano/assets.{AssetName, Lovelace}
use cardano/transaction.{InlineDatum, Output, OutputReference, Transaction}
use contracts_library/smart_wallet/types.{WalletDatum}
use contracts_library/smart_wallet/withdrawal_scripts/hidden_outflow_logic.{
  no_hidden_outflows,
}
use scriven/funder_ledger_logic.{Funder, FunderLedger}

/// Compile-time configuration.
pub type AdminConfig {
  /// POSIX ms from which the vault may close; equals the vote gate's `term_end`.
  term_end: Int,
  /// Largest fee a Close may pay out of the vault.
  max_close_fee: Lovelace,
  /// Shares below this are dust and go to the largest funder instead.
  min_payout: Lovelace,
}

/// Ceiling on `max_close_fee`, so a Close can never be mostly fee.
pub const close_fee_ceiling: Lovelace = 3_000_000

/// Ceiling on `min_payout`, so a configured dust threshold can never swallow real refunds.
pub const min_payout_ceiling: Lovelace = 2_000_000

/// The configuration is usable and cannot be set to skip refunds.
pub fn config_valid(config: AdminConfig) -> Bool {
  and {
    config.max_close_fee > 0,
    config.max_close_fee <= close_fee_ceiling,
    config.min_payout > 0,
    config.min_payout <= min_payout_ceiling,
  }
}

/// The wallet hash depends on the admin, so a wallet is recognised as holding its own policy's NFT.
pub fn is_wallet_like(output: Output, wallet_token_name: AssetName) -> Bool {
  when output.address.payment_credential is {
    Script(hash) ->
      assets.quantity_of(output.value, hash, wallet_token_name) == 1
    _ -> False
  }
}

/// Approve this transaction as the wallet's admin.
pub fn validate_withdraw(
  self: Transaction,
  seed_utxo: OutputReference,
  wallet_token_name: AssetName,
  config: AdminConfig,
) -> Bool {
  let wallets = list.filter(
    self.inputs,
    fn(input) { is_wallet_like(input.output, wallet_token_name) },
  )
  config_valid(config) && when wallets is {
    [] -> validate_launch(self, seed_utxo, wallet_token_name)
    [wallet] -> validate_close(self, wallet.output, wallet_token_name, config)
    _ -> False
  }
}

/// Spending the seed makes launch one-shot; one NFT stops a twin wallet sharing this admin.
pub fn validate_launch(
  self: Transaction,
  seed_utxo: OutputReference,
  wallet_token_name: AssetName,
) -> Bool {
  let minted_wallets = list.filter(
    assets.flatten(self.mint),
    fn(asset) {
      let (_, name, quantity) = asset
      name == wallet_token_name && quantity == 1
    },
  )
  and {
    list.any(self.inputs, fn(input) { input.output_reference == seed_utxo }),
    list.length(minted_wallets) == 1,
  }
}

/// After `term_end`: burn the NFT, cap the fee, no hidden outflow, refund every funder pro rata.
pub fn validate_close(
  self: Transaction,
  wallet: Output,
  wallet_token_name: AssetName,
  config: AdminConfig,
) -> Bool {
  expect Script(wallet_hash) = wallet.address.payment_credential
  expect Finite(lower) = self.validity_range.lower_bound.bound_type
  expect InlineDatum(raw) = wallet.datum
  expect datum: WalletDatum = raw
  expect [Pair(_, ledger_data)] = datum.depositors
  expect ledger: FunderLedger = ledger_data
  let pot = assets.lovelace_of(wallet.value) - self.fee
  and {
    lower >= config.term_end,
    assets.quantity_of(self.mint, wallet_hash, wallet_token_name) == -1,
    self.fee <= config.max_close_fee,
    no_hidden_outflows(self),
    refunds_paid(self.outputs, ledger.funders, pot, config.min_payout),
  }
}

/// Lovelace sent to `address` across `outputs`.
pub fn paid_to(outputs: List<Output>, address: Address) -> Lovelace {
  list.foldl(
    outputs,
    0,
    fn(output, acc) {
      if output.address == address {
        acc + assets.lovelace_of(output.value)
      } else {
        acc
      }
    },
  )
}

/// The first funder with the largest amount.
pub fn largest(funders: List<Funder>) -> Option<Funder> {
  list.foldl(
    funders,
    None,
    fn(funder: Funder, best: Option<Funder>) {
      when best is {
        None -> Some(funder)
        Some(b) ->
          if funder.amount > b.amount {
            Some(funder)
          } else {
            best
          }
      }
    },
  )
}

/// Each share `floor(pot * amount / total)` at or above `min_payout` is paid; the largest funder takes the rest.
pub fn refunds_paid(
  outputs: List<Output>,
  funders: List<Funder>,
  pot: Lovelace,
  min_payout: Lovelace,
) -> Bool {
  if pot < min_payout {
    True
  } else {
    let total = list.foldl(
      funders,
      0,
      fn(f: Funder, acc: Int) { acc + f.amount },
    )
    expect total > 0
    expect Some(top) = largest(funders)
    let shares = list.filter_map(
      funders,
      fn(f: Funder) {
        if f.address == top.address {
          None
        } else {
          let share = pot * f.amount / total
          if share >= min_payout {
            Some(Pair(f.address, share))
          } else {
            None
          }
        }
      },
    )
    let owed = list.foldl(
      shares,
      0,
      fn(s: Pair<Address, Int>, acc: Int) { acc + s.2nd },
    )
    and {
      list.all(
        shares,
        fn(s: Pair<Address, Int>) { paid_to(outputs, s.1st) >= s.2nd },
      ),
      paid_to(outputs, top.address) >= pot - owed,
    }
  }
}
