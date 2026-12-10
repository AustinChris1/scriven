//// Security tests for `scriven_admin`; each rejection changes one thing from a passing tx.

use aiken/interval
use cardano/address.{Address, Script, from_script, from_verification_key}
use cardano/assets
use cardano/certificate.{RegisterCredential, UnregisterCredential}
use cardano/governance.{NicePoll, ProposalProcedure}
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Transaction, placeholder,
}
use contracts_library/smart_wallet/types.{WalletDatum}
use scriven/admin_logic.{
  AdminConfig, close_fee_ceiling, config_valid, largest, min_payout_ceiling,
  refunds_paid, validate_withdraw,
}
use scriven/funder_ledger_logic.{Funder, FunderLedger}

const wallet_hash: ByteArray =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const other_wallet_hash: ByteArray =
  #"abababababababababababababababababababababababababababab"

const ledger_hash: ByteArray =
  #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

const gate_hash: ByteArray =
  #"cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd"

const alice_key: ByteArray =
  #"22222222222222222222222222222222222222222222222222222222"

const bob_key: ByteArray =
  #"33333333333333333333333333333333333333333333333333333333"

const carol_key: ByteArray =
  #"44444444444444444444444444444444444444444444444444444444"

const keeper_key: ByteArray =
  #"99999999999999999999999999999999999999999999999999999999"

const token_name: ByteArray = "scriven"

const ada: Int = 1_000_000

const term_end: Int = 100_000_000

const fee: Int = 300_000

fn config() -> AdminConfig {
  AdminConfig { term_end, max_close_fee: 2 * ada, min_payout: 2 * ada }
}

fn seed() -> OutputReference {
  OutputReference {
    transaction_id: #"5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed",
    output_index: 0,
  }
}

fn addr(key: ByteArray) -> Address {
  from_verification_key(key)
}

fn pay(key: ByteArray, lovelace: Int) -> Output {
  Output {
    address: addr(key),
    value: assets.from_lovelace(lovelace),
    datum: transaction.NoDatum,
    reference_script: None,
  }
}

/// Alice put in 60, Bob 30, Carol 10 (total 100 ADA).
fn funders() -> List<Funder> {
  [
    Funder { address: addr(alice_key), amount: 60 * ada },
    Funder { address: addr(bob_key), amount: 30 * ada },
    Funder { address: addr(carol_key), amount: 10 * ada },
  ]
}

fn wallet_input(hash: ByteArray, lovelace: Int, index: Int) -> Input {
  let ledger: Data = FunderLedger { funders: funders() }
  let gate_state: Data = 0
  let datum: Data = WalletDatum {
    spenders: [Pair(gate_hash, gate_state)],
    depositors: [Pair(ledger_hash, ledger)],
  }
  Input {
    output_reference: OutputReference {
      transaction_id: #"0000000000000000000000000000000000000000000000000000000000000000",
      output_index: index,
    },
    output: Output {
      address: from_script(hash),
      value: assets.from_lovelace(lovelace) |> assets.add(hash, token_name, 1),
      datum: InlineDatum(datum),
      reference_script: None,
    },
  }
}

/// What remains in the vault: 80.3 ADA, so the pot after the fee is 80 ADA.
const vault: Int = 80_300_000

/// Shares of the 80 ADA pot: Alice 48, Bob 24, Carol 8.
fn close_tx(outputs: List<Output>) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [wallet_input(wallet_hash, vault, 0)],
    outputs,
    fee,
    mint: assets.from_asset(wallet_hash, token_name, -1),
    extra_signatories: [keeper_key],
    validity_range: interval.after(term_end),
  }
}

fn fair_refunds() -> List<Output> {
  [pay(alice_key, 48 * ada), pay(bob_key, 24 * ada), pay(carol_key, 8 * ada)]
}

fn run(tx: Transaction) -> Bool {
  validate_withdraw(tx, seed(), token_name, config())
}

// ------------------------------------------------------------ Close: accept

test t13_fair_close_accepted() {
  run(close_tx(fair_refunds()))
}

test t13_keeper_may_take_change_from_own_inputs() {
  run(close_tx(list_append(fair_refunds(), pay(keeper_key, 8 * ada))))
}

test t13_rounding_dust_goes_to_largest_funder() {
  // 3 funders of 1 lovelace-odd split: pot not divisible; largest takes rest.
  refunds_paid(
    [pay(alice_key, 48 * ada + 1), pay(bob_key, 24 * ada)],
    [
      Funder { address: addr(alice_key), amount: 60 * ada },
      Funder { address: addr(bob_key), amount: 30 * ada },
      Funder { address: addr(carol_key), amount: 1 },
    ],
    72 * ada + 1,
    2 * ada,
  )
}

test t13_dust_pot_needs_no_refund() {
  refunds_paid([], funders(), 2 * ada - 1, 2 * ada)
}

// ---------------------------------------------- 12. Close before term_end

test t12_close_before_term_end_rejected() fail {
  run(
    Transaction {
      ..close_tx(fair_refunds()),
      validity_range: interval.after(term_end - 1),
    },
  )
}

test t12_close_with_open_lower_bound_rejected() fail {
  run(
    Transaction {
      ..close_tx(fair_refunds()),
      validity_range: interval.before(term_end + 10),
    },
  )
}

// ------------------------------------------ 13. underpaying or misrouting

test t13_underpaying_a_small_funder_rejected() fail {
  run(
    close_tx(
      [
        pay(alice_key, 48 * ada + 1),
        pay(bob_key, 24 * ada),
        pay(carol_key, 8 * ada - 1),
      ],
    ),
  )
}

test t13_underpaying_the_largest_funder_rejected() fail {
  run(
    close_tx(
      [
        pay(alice_key, 48 * ada - 1),
        pay(bob_key, 24 * ada),
        pay(carol_key, 8 * ada),
        pay(keeper_key, 1),
      ],
    ),
  )
}

test t13_paying_the_wrong_address_rejected() fail {
  run(
    close_tx(
      [
        pay(alice_key, 48 * ada),
        pay(keeper_key, 24 * ada),
        pay(carol_key, 8 * ada),
      ],
    ),
  )
}

test t13_close_with_no_refunds_rejected() fail {
  run(close_tx([pay(keeper_key, 80 * ada)]))
}

// ------------------------------------------------------- 14. fee too high

test t14_fee_above_cap_rejected() fail {
  run(Transaction { ..close_tx(fair_refunds()), fee: 2 * ada + 1 })
}

// -------------------------------------------------- 15. hidden outflows

test t15_close_with_proposal_rejected() fail {
  run(
    Transaction {
      ..close_tx(fair_refunds()),
      proposal_procedures: [
        ProposalProcedure {
          deposit: 1_000 * ada,
          return_address: Script(keeper_key),
          governance_action: NicePoll,
        },
      ],
    },
  )
}

test t15_close_with_treasury_donation_rejected() fail {
  run(Transaction { ..close_tx(fair_refunds()), treasury_donation: Some(1) })
}

test t15_close_with_deposit_taking_certificate_rejected() fail {
  run(
    Transaction {
      ..close_tx(fair_refunds()),
      certificates: [
        RegisterCredential { credential: Script(keeper_key), deposit: Never },
      ],
    },
  )
}

test t15_close_with_unregistrations_accepted() {
  // Unregistering the delegated scripts refunds their deposits: allowed.
  run(
    Transaction {
      ..close_tx(fair_refunds()),
      certificates: [
        UnregisterCredential { credential: Script(gate_hash), refund: Never },
        UnregisterCredential { credential: Script(ledger_hash), refund: Never },
      ],
    },
  )
}

// -------------------------------------- 16. UpdatePermissions never passes

test t16_update_permissions_rejected() fail {
  // Wallet spent and recreated without burning its NFT, as UpdatePermissions would.
  let wallet = wallet_input(wallet_hash, vault, 0)
  run(
    Transaction {
      ..placeholder,
      inputs: [wallet],
      outputs: [wallet.output],
      validity_range: interval.after(term_end),
    },
  )
}

test t16_update_permissions_rejected_even_after_term() fail {
  // Same, with refunds paid and after the term: still no burn, still rejected.
  run(Transaction { ..close_tx(fair_refunds()), mint: assets.zero })
}

test t16_two_wallets_in_one_close_rejected() fail {
  run(
    Transaction {
      ..close_tx(fair_refunds()),
      inputs: [
        wallet_input(wallet_hash, vault, 0),
        wallet_input(other_wallet_hash, vault, 1),
      ],
      mint: assets.from_asset(wallet_hash, token_name, -1)
        |> assets.add(other_wallet_hash, token_name, -1),
    },
  )
}

// ---------------------------------------------------------------- Launch

fn launch_tx() -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [
      Input { output_reference: seed(), output: pay(alice_key, 100 * ada) },
    ],
    mint: assets.from_asset(wallet_hash, token_name, 1),
  }
}

test launch_spending_the_seed_accepted() {
  run(launch_tx())
}

test launch_without_the_seed_rejected() fail {
  run(
    Transaction {
      ..launch_tx(),
      inputs: [
        Input {
          output_reference: OutputReference {
            transaction_id: #"1111111111111111111111111111111111111111111111111111111111111111",
            output_index: 0,
          },
          output: pay(alice_key, 100 * ada),
        },
      ],
    },
  )
}

test launch_of_two_wallets_rejected() fail {
  run(
    Transaction {
      ..launch_tx(),
      mint: assets.from_asset(wallet_hash, token_name, 1)
        |> assets.add(other_wallet_hash, token_name, 1),
    },
  )
}

test largest_picks_first_maximum() {
  largest(
    [
      Funder { address: addr(bob_key), amount: 5 },
      Funder { address: addr(alice_key), amount: 9 },
      Funder { address: addr(carol_key), amount: 9 },
    ],
  ) == Some(Funder { address: addr(alice_key), amount: 9 })
}

fn list_append(xs: List<Output>, x: Output) -> List<Output> {
  when xs is {
    [] -> [x]
    [y, ..ys] -> [y, ..list_append(ys, x)]
  }
}

// ----------------------------------------------- hostile admin configurations

test config_bounds() {
  and {
    config_valid(config()),
    config_valid(
      AdminConfig {
        ..config(),
        max_close_fee: close_fee_ceiling,
        min_payout: min_payout_ceiling,
      },
    ),
    !config_valid(
      AdminConfig { ..config(), max_close_fee: close_fee_ceiling + 1 },
    ),
    !config_valid(
      AdminConfig { ..config(), min_payout: min_payout_ceiling + 1 },
    ),
    !config_valid(AdminConfig { ..config(), min_payout: 0 }),
    !config_valid(AdminConfig { ..config(), max_close_fee: 0 }),
  }
}

test huge_dust_threshold_cannot_skip_refunds() fail {
  validate_withdraw(
    close_tx([pay(keeper_key, 80 * ada)]),
    seed(),
    token_name,
    AdminConfig { ..config(), min_payout: 1_000 * ada },
  )
}
