//// Scriven `funder_ledger`: records each funder's deposit so the vault can
//// refund everyone pro rata at Close. Logic and state types live in
//// scriven/funder_ledger_logic.

use cardano/address.{Credential, Script}
use cardano/assets.{AssetName}
use cardano/certificate.{Certificate}
use cardano/transaction.{Transaction}
use contracts_library/smart_wallet/withdrawal
use scriven/funder_ledger_logic.{
  FunderLedgerConfig, config_valid, initial_state_valid, validate_withdraw,
}

validator funder_ledger(
  wallet: Credential,
  wallet_token_name: AssetName,
  config: FunderLedgerConfig,
) {
  publish(_redeemer: Data, certificate: Certificate, self: Transaction) {
    withdrawal.reference_publish(
      certificate,
      self,
      wallet,
      wallet_token_name,
      withdrawal.Depositor,
      fn(d) {
        config_valid(config) && initial_state_valid(
          self,
          wallet,
          wallet_token_name,
          d,
        )
      },
    )
  }

  withdraw(_redeemer: Data, account: Credential, self: Transaction) {
    expect Script(own_hash) = account
    validate_withdraw(self, wallet, wallet_token_name, own_hash, config)
  }

  else(_) {
    fail
  }
}
