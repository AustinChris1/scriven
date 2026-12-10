//// Scriven — `scriven_admin`, the smart wallet's `admin` credential.
////
//// The library's smart wallet lets its admin rewrite the wallet's permissions
//// (`UpdatePermissions`) and `Close` it, and its Close places no constraint on
//// where the funds go. Scriven makes the admin a script that approves exactly
//// two things:
////
//// - **Launch**: the one transaction that spends `seed_utxo` and mints the
////   single wallet NFT.
//// - **Close**: after `term_end`, only if every funder recorded by
////   `funder_ledger` receives their pro-rata share of what is left.
////
//// Everything else — notably any `UpdatePermissions`, which could drop
//// `vote_gate` — is rejected, so the vault's rules are frozen at launch.
////
//// The admin cannot take the wallet's hash as a parameter: the wallet's hash
//// depends on the admin. It recognises a wallet input self-certifyingly
//// instead: a script-locked UTxO holding one `wallet_token_name` token under a
//// policy equal to its own payment script hash (the smart wallet is a
//// multivalidator, so its NFT policy is its payment hash).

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
  /// The vault may close from this time on (POSIX ms); equals the vote gate's
  /// `term_end`.
  term_end: Int,
  /// Largest fee a Close may pay out of the vault.
  max_close_fee: Lovelace,
  /// Shares below this are dust and go to the largest funder instead.
  min_payout: Lovelace,
}

/// The configuration is usable.
pub fn config_valid(config: AdminConfig) -> Bool {
  config.max_close_fee > 0 && config.min_payout > 0
}

/// A script-locked UTxO holding exactly one `wallet_token_name` token under
/// its own payment script hash.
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

/// Launch: the seed is spent here (so this can happen once), and exactly one
/// wallet NFT is minted (so the seed cannot launch a second wallet that
/// shares this admin).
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

/// Close: after `term_end`, burning the wallet NFT, with a bounded fee, no
/// hidden outflow, and every funder refunded pro rata.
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

/// Pro-rata refunds of `pot`: every funder other than the largest whose share
/// `floor(pot × amount / total)` reaches `min_payout` receives at least that
/// share; the largest funder receives at least everything else (rounding and
/// dust). A pot below `min_payout` is dust and needs no refund.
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
