//// Stateless spender: every payout sends `fee_bps` of the wallet's net outflow to the protocol treasury.

use cardano/address.{Address, Credential}
use cardano/assets.{AssetName, Lovelace}
use cardano/transaction.{Transaction}
use scriven/admin_logic.{paid_to}
use scriven/vote_gate_logic.{net_outflow}

/// Compile-time configuration.
pub type ProtocolFeeConfig {
  /// Basis points of each payout owed to the treasury (200 = 2%).
  fee_bps: Int,
  /// Where the fee goes.
  treasury: Address,
}

/// At most 10%, so a fee can never take the payout.
pub fn config_valid(config: ProtocolFeeConfig) -> Bool {
  config.fee_bps > 0 && config.fee_bps <= 1_000
}

/// Fee owed on `outflow` lovelace, rounded down; nothing on an inflow.
pub fn fee_owed(outflow: Lovelace, fee_bps: Int) -> Lovelace {
  if outflow <= 0 {
    0
  } else {
    outflow * fee_bps / 10_000
  }
}

/// The treasury receives at least the fee on this spend's net outflow.
pub fn fee_paid(
  self: Transaction,
  wallet: Credential,
  wallet_token_name: AssetName,
  config: ProtocolFeeConfig,
) -> Bool {
  config_valid(config) && paid_to(self.outputs, config.treasury) >= fee_owed(
    net_outflow(self, wallet, wallet_token_name),
    config.fee_bps,
  )
}
