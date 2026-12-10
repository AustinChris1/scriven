//// `scriven_admin` validator; logic in scriven/admin_logic.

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
  /// Registration only: no deregistration, so nobody can block the refund Close.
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
