import { describe, expect, it } from "vitest";

import {
  compareActions,
  drepId,
  listDeployments,
  nextPeriodState,
  periodEnd,
  protocolFeeOwed,
  claimable,
  vaultReserve,
  prune,
  refundShares,
} from "./scriven.js";

const tx = (c: string) => c.repeat(64);
const action = (c: string, index = 0) => ({ txHash: tx(c), index });

describe("prune", () => {
  const paid = [
    { action: action("a"), paidAt: 1_000 },
    { action: action("b"), paidAt: 2_000 },
  ];

  it("keeps an entry while paidAt + retention is still ahead of now", () => {
    expect(prune(paid, 1_499, 500)).toEqual(paid);
  });

  it("drops an entry exactly at its retention boundary, like the validator", () => {
    expect(prune(paid, 1_500, 500)).toEqual([paid[1]]);
  });

  it("preserves order", () => {
    expect(prune([...paid].reverse(), 0, 500).map((p) => p.paidAt)).toEqual([2_000, 1_000]);
  });
});

describe("compareActions", () => {
  it("orders by transaction id bytes, then index, as the ledger stores votes", () => {
    const sorted = [action("c", 0), action("a", 2), action("b", 0), action("a", 1)].sort(
      compareActions,
    );
    expect(sorted).toEqual([action("a", 1), action("a", 2), action("b", 0), action("c", 0)]);
  });

  it("ignores hex case", () => {
    expect(compareActions(action("A"), action("a"))).toBe(0);
    expect(compareActions(action("0"), action("F"))).toBeLessThan(0);
  });
});

describe("spending period", () => {
  it("ends at the next multiple of the interval", () => {
    expect(periodEnd(0, 100)).toBe(100);
    expect(periodEnd(99, 100)).toBe(100);
    expect(periodEnd(100, 100)).toBe(200);
  });

  it("accumulates within a period and resets in the next", () => {
    const first = nextPeriodState({ period: 0, accSpend: 0 }, 10, 100, 5);
    expect(first).toEqual({ period: 100, accSpend: 5 });
    expect(nextPeriodState(first, 50, 100, 7)).toEqual({ period: 100, accSpend: 12 });
    expect(nextPeriodState(first, 150, 100, 7)).toEqual({ period: 200, accSpend: 7 });
  });
});

describe("refundShares", () => {
  const sum = (r: { lovelace: bigint }[]) => r.reduce((a, s) => a + s.lovelace, 0n);

  it("splits pro rata and gives rounding to the largest funder", () => {
    const r = refundShares(
      [
        { address: "a", amount: 3 },
        { address: "b", amount: 5 },
        { address: "c", amount: 2 },
      ],
      101,
      1,
    );
    expect(r).toEqual([
      { address: "b", lovelace: 51n },
      { address: "a", lovelace: 30n },
      { address: "c", lovelace: 20n },
    ]);
  });

  it("folds dust shares into the largest funder", () => {
    const r = refundShares(
      [
        { address: "big", amount: 1_000 },
        { address: "tiny", amount: 1 },
      ],
      10_010,
      100,
    );
    expect(r).toEqual([{ address: "big", lovelace: 10_010n }]);
  });

  it("breaks a tie for largest on the first funder, like the validator", () => {
    const r = refundShares(
      [
        { address: "a", amount: 5 },
        { address: "b", amount: 5 },
      ],
      11,
      1,
    );
    expect(r[0]).toEqual({ address: "a", lovelace: 6n });
  });

  it("pays nothing when the pot itself is dust", () => {
    expect(refundShares([{ address: "a", amount: 1 }], 99, 100)).toEqual([]);
  });

  it("always pays out exactly the pot, with every share at least min payout", () => {
    let seed = 7;
    const rand = (n: number) => ((seed = (seed * 48271) % 2147483647) % n) + 1;
    for (let i = 0; i < 200; i++) {
      const funders = Array.from({ length: rand(8) }, (_, j) => ({
        address: `f${j}`,
        amount: rand(50_000_000),
      }));
      const pot = rand(500_000_000);
      const min = rand(2_000_000);
      const r = refundShares(funders, pot, min);
      if (pot < min) {
        expect(r).toEqual([]);
        continue;
      }
      expect(sum(r)).toBe(BigInt(pot));
      expect(new Set(r.map((s) => s.address)).size).toBe(r.length);
      for (const s of r.slice(1)) expect(s.lovelace >= BigInt(min)).toBe(true);
    }
  });
});

describe("protocolFeeOwed", () => {
  const terms = (bps?: number) =>
    ({ protocolFee: bps === undefined ? undefined : { bps, treasury: "addr_test1" } }) as never;

  it("takes basis points of the payout, rounded down like protocol_fee", () => {
    expect(protocolFeeOwed(terms(200), 5_000_000)).toBe(100_000);
    expect(protocolFeeOwed(terms(200), 10_000_049)).toBe(200_000);
  });

  it("is zero without a fee or without a payout", () => {
    expect(protocolFeeOwed(terms(), 5_000_000)).toBe(0);
    expect(protocolFeeOwed(terms(200), 0)).toBe(0);
  });
});

describe("drepId", () => {
  it("encodes a key hash as a CIP-129 DRep id", () => {
    expect(drepId("12dcc3abb947852608a14418602109503a4e64dd2f0bc5e8f018b843")).toBe(
      "drep1ygfdesath9rc2fsg59zpscppp9gr5nnym5hsh30g7qvtssc24kd5y",
    );
  });
});

describe("listDeployments", () => {
  it("skips label rows that are not valid Scriven records", async () => {
    const fetcher = {
      get: async () => [
        { tx_hash: tx("1"), json_metadata: { v: 1, d: ["{not json"] } },
        { tx_hash: tx("2"), json_metadata: { v: 1, d: [JSON.stringify({ version: 2 })] } },
        { tx_hash: tx("3"), json_metadata: "spam" },
      ],
    };
    expect(await listDeployments(fetcher as never)).toEqual([]);
  });
});

describe("claim limits", () => {
  const t = { perVote: 5_000_000 } as never;
  it("reserves the vault's min UTxO, growing with new paid entries", () => {
    const empty = "00".repeat(442);
    expect(vaultReserve(empty, 0)).toBeGreaterThan((160 + 442) * 4_310);
    expect(vaultReserve(empty, 9)).toBeGreaterThan(vaultReserve(empty, 0));
    // 788 bytes after 7 entries fitted in 5 ADA on preprod; the reserve covers that state.
    expect(vaultReserve("00".repeat(788), 0)).toBeGreaterThanOrEqual(4_700_000);
  });
  it("never pays more than the vault can spare", () => {
    expect(claimable(t, 9, 50_000_000, 27_000_000, 5_600_000)).toBe(21_400_000);
    expect(claimable(t, 2, 50_000_000, 27_000_000, 5_600_000)).toBe(10_000_000);
    expect(claimable(t, 9, 15_000_000, 27_000_000, 5_600_000)).toBe(15_000_000);
    expect(claimable(t, 1, 50_000_000, 5_000_000, 5_600_000)).toBe(0);
  });
});
