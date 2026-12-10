//// Security tests for `protocol_fee`; each rejection changes one thing from a passing payout.

use cardano/address.{
  Address, Inline, Script, VerificationKey, from_script, from_verification_key,
}
use cardano/assets
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}
use contracts_library/smart_wallet/types.{WalletDatum}
use contracts_library/smart_wallet/withdrawal
use scriven/protocol_fee_logic.{
  ProtocolFeeConfig, config_valid, fee_owed, fee_paid,
}

const wallet_hash: ByteArray =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const fee_hash: ByteArray =
  #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

const drep_key: ByteArray =
  #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccc"

const treasury_key: ByteArray =
  #"11111111111111111111111111111111111111111111111111111111"

const token_name: ByteArray = "scriven"

const ada: Int = 1_000_000

fn treasury() -> Address {
  from_verification_key(treasury_key)
}

fn config() -> ProtocolFeeConfig {
  ProtocolFeeConfig { fee_bps: 200, treasury: treasury() }
}

fn wallet_utxo(lovelace: Int, own: Data) -> Output {
  let datum: Data = WalletDatum {
    spenders: [Pair(fee_hash, own)],
    depositors: [],
  }
  Output {
    address: from_script(wallet_hash),
    value: assets.from_lovelace(lovelace)
      |> assets.add(wallet_hash, token_name, 1),
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

fn pay(address: Address, lovelace: Int) -> Output {
  Output {
    address,
    value: assets.from_lovelace(lovelace),
    datum: NoDatum,
    reference_script: None,
  }
}

/// A wallet spend of `before - after`, with `extra` outputs beside the wallet output.
fn spend(
  before: Int,
  after: Int,
  extra: List<Output>,
  own_out: Data,
) -> Transaction {
  let stateless: Data = 0
  Transaction {
    ..placeholder,
    inputs: [
      Input {
        output_reference: OutputReference {
          transaction_id: #"0000000000000000000000000000000000000000000000000000000000000000",
          output_index: 0,
        },
        output: wallet_utxo(before, stateless),
      },
    ],
    outputs: [wallet_utxo(after, own_out), ..extra],
  }
}

/// The validator's withdraw path: the library's stateless guard plus the fee rule.
fn run_with(tx: Transaction, cfg: ProtocolFeeConfig) -> Bool {
  withdrawal.reference_withdraw(
    tx,
    Script(wallet_hash),
    token_name,
    fee_hash,
    withdrawal.Spender,
    fn(t) { fee_paid(t, Script(wallet_hash), token_name, cfg) },
  )
}

fn run(tx: Transaction) -> Bool {
  run_with(tx, config())
}

fn stateless() -> Data {
  let marker: Data = 0
  marker
}

/// The passing baseline: 10 ADA leaves, 0.2 ADA to the treasury, 9.8 ADA to the DRep.
fn happy_tx() -> Transaction {
  spend(
    100 * ada,
    90 * ada,
    [pay(from_verification_key(drep_key), 9_800_000), pay(treasury(), 200_000)],
    stateless(),
  )
}

test fee_paid_in_full_accepted() {
  run(happy_tx())
}

test fee_rounds_down() {
  fee_owed(10_000_049, 200) == 200_000 && run(
    spend(
      100 * ada,
      100 * ada - 10_000_049,
      [
        pay(from_verification_key(drep_key), 9_800_049),
        pay(treasury(), 200_000),
      ],
      stateless(),
    ),
  )
}

test fee_split_over_two_treasury_outputs_accepted() {
  run(
    spend(
      100 * ada,
      90 * ada,
      [
        pay(from_verification_key(drep_key), 9_800_000),
        pay(treasury(), 150_000),
        pay(treasury(), 50_000),
      ],
      stateless(),
    ),
  )
}

test no_outflow_owes_nothing() {
  run(spend(100 * ada, 100 * ada, [], stateless()))
}

test underpaid_fee_rejected() fail {
  run(
    spend(
      100 * ada,
      90 * ada,
      [
        pay(from_verification_key(drep_key), 9_800_001),
        pay(treasury(), 199_999),
      ],
      stateless(),
    ),
  )
}

test fee_without_treasury_output_rejected() fail {
  run(
    spend(
      100 * ada,
      90 * ada,
      [pay(from_verification_key(drep_key), 10 * ada)],
      stateless(),
    ),
  )
}

test fee_to_treasury_key_with_other_stake_rejected() fail {
  let elsewhere = Address {
    payment_credential: VerificationKey(treasury_key),
    stake_credential: Some(Inline(VerificationKey(drep_key))),
  }
  run(
    spend(
      100 * ada,
      90 * ada,
      [pay(from_verification_key(drep_key), 9_800_000), pay(elsewhere, 200_000)],
      stateless(),
    ),
  )
}

test rewritten_own_data_rejected() fail {
  let tampered: Data = 1
  run(
    spend(
      100 * ada,
      90 * ada,
      [
        pay(from_verification_key(drep_key), 9_800_000),
        pay(treasury(), 200_000),
      ],
      tampered,
    ),
  )
}

test config_bounds() {
  and {
    config_valid(config()),
    config_valid(ProtocolFeeConfig { fee_bps: 1_000, treasury: treasury() }),
    !config_valid(ProtocolFeeConfig { fee_bps: 0, treasury: treasury() }),
    !config_valid(ProtocolFeeConfig { fee_bps: 1_001, treasury: treasury() }),
  }
}

test invalid_config_rejects_every_payout() fail {
  run_with(happy_tx(), ProtocolFeeConfig { fee_bps: 0, treasury: treasury() })
}
