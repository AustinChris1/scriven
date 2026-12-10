//// Scriven `scriven_admin`: the smart wallet's admin. Approves only the
//// one-shot launch and, after the term, a Close that refunds every funder pro
//// rata. Logic lives in scriven/admin_logic.

use cardano/address.{Credential}
use cardano/assets.{AssetName}
use cardano/certificate.{Certificate}
use cardano/transaction.{OutputReference, Transaction}
use contracts_library/withdraw_zero.{accept_registration}
use scriven/admin_logic.{AdminConfig, config_valid, validate_withdraw}

validator scriven_admin(
  seed_utxo: OutputReference,
  wallet_token_name: AssetName,
  config: AdminConfig,
) {
  /// Registration only; it can never be deregistered, so no one can remove
  /// the admin's stake credential to block the refund Close.
  publish(_redeemer: Data, certificate: Certificate, _self: Transaction) {
    config_valid(config) && accept_registration(certificate)
  }

  withdraw(_redeemer: Data, _account: Credential, self: Transaction) {
    validate_withdraw(self, seed_utxo, wallet_token_name, config)
  }

  else(_) {
    fail
  }
}
