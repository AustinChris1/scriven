//// Security tests for `funder_ledger` (spec/funder_ledger.md, test 11).
////
//// Every rejecting test changes exactly one thing from a passing deposit.

use aiken/interval
use cardano/address.{Address, Script, from_script, from_verification_key}
use cardano/assets
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Transaction, placeholder,
}
use contracts_library/smart_wallet/types.{WalletDatum}
use scriven/funder_ledger_logic.{
  Funder, FunderLedger, FunderLedgerConfig, addresses_unique, credited,
  initial_state_valid, validate_withdraw,
}

const wallet_hash: ByteArray =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const ledger_hash: ByteArray =
  #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

const deployer_key: ByteArray =
  #"11111111111111111111111111111111111111111111111111111111"

const alice_key: ByteArray =
  #"22222222222222222222222222222222222222222222222222222222"

const bob_key: ByteArray =
  #"33333333333333333333333333333333333333333333333333333333"

const token_name: ByteArray = "scriven"

const ada: Int = 1_000_000

const funding_end: Int = 10_000_000

fn config() -> FunderLedgerConfig {
  FunderLedgerConfig { funding_end, min_deposit: 10 * ada, max_funders: 3 }
}

fn addr(key: ByteArray) -> Address {
  from_verification_key(key)
}

fn funder(key: ByteArray, amount: Int) -> Funder {
  Funder { address: addr(key), amount }
}

fn wallet_utxo(lovelace: Int, funders: List<Funder>, extra: Int) -> Output {
  let ledger: Data = FunderLedger { funders }
  let datum: Data = WalletDatum {
    spenders: [],
    depositors: [Pair(ledger_hash, ledger)],
  }
  let base = assets.from_lovelace(lovelace)
    |> assets.add(wallet_hash, token_name, 1)
  Output {
    address: from_script(wallet_hash),
    value: if extra > 0 {
      assets.add(base, #"cafe", "token", extra)
    } else {
      base
    },
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

fn deposit_tx(
  current: List<Funder>,
  next: List<Funder>,
  before: Int,
  after: Int,
  signers: List<ByteArray>,
  upper: Int,
) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [
      Input {
        output_reference: OutputReference {
          transaction_id: #"0000000000000000000000000000000000000000000000000000000000000000",
          output_index: 0,
        },
        output: wallet_utxo(before, current, 0),
      },
    ],
    outputs: [wallet_utxo(after, next, 0)],
    extra_signatories: signers,
    validity_range: interval.between(0, upper),
  }
}

fn run(tx: Transaction) -> Bool {
  validate_withdraw(tx, Script(wallet_hash), token_name, ledger_hash, config())
}

const start: List<Funder> = []

fn genesis() -> List<Funder> {
  [funder(deployer_key, 5 * ada)]
}

// ------------------------------------------------------------- accepted

test t11_new_funder_appended() {
  run(
    deposit_tx(
      genesis(),
      [funder(deployer_key, 5 * ada), funder(alice_key, 50 * ada)],
      5 * ada,
      55 * ada,
      [alice_key],
      funding_end - 1,
    ),
  )
}

test t11_existing_funder_tops_up() {
  run(
    deposit_tx(
      [funder(deployer_key, 5 * ada), funder(alice_key, 50 * ada)],
      [funder(deployer_key, 5 * ada), funder(alice_key, 70 * ada)],
      55 * ada,
      75 * ada,
      [alice_key],
      funding_end - 1,
    ),
  )
}

// ------------------------------------------------------------- rejected

test t11_deposit_at_funding_end_rejected() fail {
  run(
    deposit_tx(
      genesis(),
      [funder(deployer_key, 5 * ada), funder(alice_key, 50 * ada)],
      5 * ada,
      55 * ada,
      [alice_key],
      funding_end,
    ),
  )
}

test t11_deposit_below_minimum_rejected() fail {
  run(
    deposit_tx(
      genesis(),
      [funder(deployer_key, 5 * ada), funder(alice_key, 10 * ada - 1)],
      5 * ada,
      15 * ada - 1,
      [alice_key],
      funding_end - 1,
    ),
  )
}

test t11_deposit_adding_a_native_token_rejected() fail {
  let tx = deposit_tx(
    genesis(),
    [funder(deployer_key, 5 * ada), funder(alice_key, 50 * ada)],
    5 * ada,
    55 * ada,
    [alice_key],
    funding_end - 1,
  )
  run(
    Transaction {
      ..tx,
      outputs: [
        wallet_utxo(
          55 * ada,
          [funder(deployer_key, 5 * ada), funder(alice_key, 50 * ada)],
          1,
        ),
      ],
    },
  )
}

test t11_crediting_an_address_that_did_not_sign_rejected() fail {
  // Bob pays, but credits Alice's address without Alice's signature.
  run(
    deposit_tx(
      genesis(),
      [funder(deployer_key, 5 * ada), funder(alice_key, 50 * ada)],
      5 * ada,
      55 * ada,
      [bob_key],
      funding_end - 1,
    ),
  )
}

test t11_credit_larger_than_deposit_rejected() fail {
  run(
    deposit_tx(
      genesis(),
      [funder(deployer_key, 5 * ada), funder(alice_key, 60 * ada)],
      5 * ada,
      55 * ada,
      [alice_key],
      funding_end - 1,
    ),
  )
}

test t11_crediting_two_funders_rejected() fail {
  run(
    deposit_tx(
      genesis(),
      [funder(deployer_key, 25 * ada), funder(alice_key, 30 * ada)],
      5 * ada,
      55 * ada,
      [alice_key, deployer_key],
      funding_end - 1,
    ),
  )
}

test t11_rewriting_another_funder_rejected() fail {
  run(
    deposit_tx(
      [funder(deployer_key, 5 * ada), funder(alice_key, 50 * ada)],
      [funder(deployer_key, 1 * ada), funder(alice_key, 74 * ada)],
      55 * ada,
      75 * ada,
      [alice_key],
      funding_end - 1,
    ),
  )
}

test t11_duplicate_address_rejected() fail {
  // Appending a second entry for an existing funder instead of topping up.
  run(
    deposit_tx(
      [funder(deployer_key, 5 * ada), funder(alice_key, 50 * ada)],
      [
        funder(deployer_key, 5 * ada),
        funder(alice_key, 50 * ada),
        funder(alice_key, 20 * ada),
      ],
      55 * ada,
      75 * ada,
      [alice_key],
      funding_end - 1,
    ),
  )
}

test t11_ledger_over_max_funders_rejected() fail {
  run(
    deposit_tx(
      [
        funder(deployer_key, 5 * ada),
        funder(alice_key, 50 * ada),
        funder(bob_key, 50 * ada),
      ],
      [
        funder(deployer_key, 5 * ada),
        funder(alice_key, 50 * ada),
        funder(bob_key, 50 * ada),
        funder(
          #"44444444444444444444444444444444444444444444444444444444",
          10 * ada,
        ),
      ],
      105 * ada,
      115 * ada,
      [#"44444444444444444444444444444444444444444444444444444444"],
      funding_end - 1,
    ),
  )
}

test t11_withdrawal_disguised_as_deposit_rejected() fail {
  // Negative delta: the "deposit" takes money out.
  run(
    deposit_tx(
      [funder(deployer_key, 5 * ada), funder(alice_key, 50 * ada)],
      [funder(deployer_key, 5 * ada), funder(alice_key, 40 * ada)],
      55 * ada,
      45 * ada,
      [alice_key],
      funding_end - 1,
    ),
  )
}

// ------------------------------------------------------- registration

fn mint_tx(funders: List<Funder>, lovelace: Int, signers: List<ByteArray>) {
  Transaction {
    ..placeholder,
    outputs: [wallet_utxo(lovelace, funders, 0)],
    extra_signatories: signers,
  }
}

test registration_credits_the_signing_deployer() {
  let tx = mint_tx(genesis(), 5 * ada, [deployer_key])
  let data: Data = FunderLedger { funders: genesis() }
  initial_state_valid(tx, Script(wallet_hash), token_name, data)
}

test registration_rejects_wrong_amount_unsigned_or_empty() {
  let data: Data = FunderLedger { funders: genesis() }
  let empty: Data = FunderLedger { funders: start }
  and {
    !initial_state_valid(
      mint_tx(genesis(), 6 * ada, [deployer_key]),
      Script(wallet_hash),
      token_name,
      data,
    ),
    !initial_state_valid(
      mint_tx(genesis(), 5 * ada, [alice_key]),
      Script(wallet_hash),
      token_name,
      data,
    ),
    !initial_state_valid(
      mint_tx(start, 5 * ada, [deployer_key]),
      Script(wallet_hash),
      token_name,
      empty,
    ),
  }
}

test credited_and_uniqueness_helpers() {
  and {
    credited(genesis(), genesis(), 1) == None,
    credited(start, [funder(alice_key, 7)], 7) == Some(addr(alice_key)),
    addresses_unique([funder(alice_key, 1), funder(bob_key, 1)]),
    !addresses_unique([funder(alice_key, 1), funder(alice_key, 2)]),
  }
}
