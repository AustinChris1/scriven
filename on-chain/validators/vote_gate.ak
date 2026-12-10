//// Scriven `vote_gate`: the wallet pays its DRep only in a transaction that
//// carries that DRep's own vote, once per governance action. Logic and state
//// types live in scriven/vote_gate_logic.

use cardano/address.{Credential, Script}
use cardano/assets.{AssetName}
use cardano/certificate.{Certificate}
use cardano/transaction.{Transaction}
use contracts_library/smart_wallet/withdrawal
use scriven/vote_gate_logic.{
  VoteGateConfig, config_valid, initial_state_valid, validate_withdraw,
}

validator vote_gate(
  wallet: Credential,
  wallet_token_name: AssetName,
  config: VoteGateConfig,
) {
  publish(_redeemer: Data, certificate: Certificate, self: Transaction) {
    withdrawal.reference_publish(
      certificate,
      self,
      wallet,
      wallet_token_name,
      withdrawal.Spender,
      fn(d) { config_valid(config) && initial_state_valid(d) },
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
