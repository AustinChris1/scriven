//// `protocol_fee` validator; logic in scriven/protocol_fee_logic.

use cardano/address.{Credential, Script}
use cardano/assets.{AssetName}
use cardano/certificate.{Certificate}
use cardano/transaction.{Transaction}
use contracts_library/smart_wallet/withdrawal
use scriven/protocol_fee_logic.{ProtocolFeeConfig, config_valid, fee_paid}

validator protocol_fee(
  wallet: Credential,
  wallet_token_name: AssetName,
  config: ProtocolFeeConfig,
) {
  publish(_redeemer: Data, certificate: Certificate, self: Transaction) {
    withdrawal.reference_publish(
      certificate,
      self,
      wallet,
      wallet_token_name,
      withdrawal.Spender,
      fn(d) { config_valid(config) && withdrawal.stateless_data_valid(d) },
    )
  }

  withdraw(_redeemer: Data, account: Credential, self: Transaction) {
    expect Script(own_hash) = account
    withdrawal.reference_withdraw(
      self,
      wallet,
      wallet_token_name,
      own_hash,
      withdrawal.Spender,
      fn(tx) { fee_paid(tx, wallet, wallet_token_name, config) },
    )
  }

  else(_) {
    fail
  }
}
