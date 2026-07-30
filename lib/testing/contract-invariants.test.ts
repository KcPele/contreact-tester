import { describe, expect, test } from "vitest";
import {
  createInvariantHistory,
  evaluateInvariants,
  requiredProbes,
} from "./contract-invariants";
import type { ContractInvariant, ContractInvariantProbeResult } from "./contract-types";

function invariant(
  rule: ContractInvariant["rule"],
  overrides: Partial<ContractInvariant> = {}
): ContractInvariant {
  return {
    id: "inv-1",
    name: "supply is backed",
    enabled: true,
    probes: [{ key: "total", functionSignature: "totalSupply()", inputs: {} }],
    rule,
    ...overrides,
  };
}

const probe = (key: string, value: unknown): ContractInvariantProbeResult => ({ key, value });

describe("evaluateInvariants — equality and comparison", () => {
  test("compares two probes numerically at arbitrary precision", () => {
    const [result] = evaluateInvariants(
      [invariant({ kind: "equals", left: "a", right: "b" })],
      [probe("a", 10n ** 30n), probe("b", (10n ** 30n).toString())],
      createInvariantHistory()
    );

    expect(result.passed).toBe(true);
  });

  test("fails when the two sides differ, reporting both", () => {
    const [result] = evaluateInvariants(
      [invariant({ kind: "equals", left: "a", right: "b" })],
      [probe("a", 100n), probe("b", 99n)],
      createInvariantHistory()
    );

    expect(result.passed).toBe(false);
    // Normalised to strings so a bigint never reaches a reporter or the store.
    expect(result.actual).toBe("100");
    expect(result.expected).toBe("99");
  });

  test("supports a literal operand so no second probe is needed", () => {
    const passing = evaluateInvariants(
      [invariant({ kind: "compare", left: "total", operator: "<=", right: "=1000000" })],
      [probe("total", 999n)],
      createInvariantHistory()
    );
    expect(passing[0].passed).toBe(true);

    const failing = evaluateInvariants(
      [invariant({ kind: "compare", left: "total", operator: "<=", right: "=100" })],
      [probe("total", 999n)],
      createInvariantHistory()
    );
    expect(failing[0].passed).toBe(false);
  });

  test("every comparison operator behaves correctly at the boundary", () => {
    const cases: Array<[ContractInvariant["rule"] & { kind: "compare" }, boolean]> = [
      [{ kind: "compare", left: "a", operator: "<", right: "=5" }, false],
      [{ kind: "compare", left: "a", operator: "<=", right: "=5" }, true],
      [{ kind: "compare", left: "a", operator: ">", right: "=5" }, false],
      [{ kind: "compare", left: "a", operator: ">=", right: "=5" }, true],
    ];

    for (const [rule, expected] of cases) {
      const [result] = evaluateInvariants(
        [invariant(rule)],
        [probe("a", 5n)],
        createInvariantHistory()
      );
      expect(result.passed, JSON.stringify(rule)).toBe(expected);
    }
  });
});

describe("evaluateInvariants — sum", () => {
  test("holds when tracked balances add up to the total", () => {
    const [result] = evaluateInvariants(
      [invariant({ kind: "sum-equals", addends: ["a", "b"], total: "total" })],
      [probe("a", 40n), probe("b", 60n), probe("total", 100n)],
      createInvariantHistory()
    );

    expect(result.passed).toBe(true);
  });

  test("breaks when the parts no longer add up", () => {
    const [result] = evaluateInvariants(
      [invariant({ kind: "sum-equals", addends: ["a", "b"], total: "total" })],
      [probe("a", 40n), probe("b", 59n), probe("total", 100n)],
      createInvariantHistory()
    );

    expect(result.passed).toBe(false);
    expect(result.actual).toBe("99");
    expect(result.expected).toBe("100");
  });

  test("refuses fractional operands rather than rounding them", () => {
    const [result] = evaluateInvariants(
      [invariant({ kind: "sum-equals", addends: ["a"], total: "total" })],
      [probe("a", "0.5"), probe("total", 1n)],
      createInvariantHistory()
    );

    expect(result.passed).toBe(false);
    expect(result.message).toContain("whole numeric");
  });
});

describe("evaluateInvariants — boolean, unchanged, monotonic", () => {
  test("asserts a boolean probe", () => {
    const [held] = evaluateInvariants(
      [invariant({ kind: "boolean", probe: "paused", expected: false })],
      [probe("paused", false)],
      createInvariantHistory()
    );
    expect(held.passed).toBe(true);

    const [broken] = evaluateInvariants(
      [invariant({ kind: "boolean", probe: "paused", expected: false })],
      [probe("paused", true)],
      createInvariantHistory()
    );
    expect(broken.passed).toBe(false);
  });

  test("unchanged records a baseline first, then compares against it", () => {
    const history = createInvariantHistory();
    const rule = invariant({ kind: "unchanged", probe: "owner" });

    const first = evaluateInvariants([rule], [probe("owner", "0xabc")], history);
    expect(first[0].passed).toBe(true);

    const same = evaluateInvariants([rule], [probe("owner", "0xabc")], history);
    expect(same[0].passed).toBe(true);

    const changed = evaluateInvariants([rule], [probe("owner", "0xdef")], history);
    expect(changed[0].passed).toBe(false);
  });

  test("unchanged compares against the baseline, not the previous step", () => {
    const history = createInvariantHistory();
    const rule = invariant({ kind: "unchanged", probe: "total" });

    evaluateInvariants([rule], [probe("total", 100n)], history);
    const drifted = evaluateInvariants([rule], [probe("total", 150n)], history);
    expect(drifted[0].passed).toBe(false);

    // Still measured against 100, so returning to 100 satisfies it again.
    const restored = evaluateInvariants([rule], [probe("total", 100n)], history);
    expect(restored[0].passed).toBe(true);
  });

  test("monotonic compares against the previous step", () => {
    const history = createInvariantHistory();
    const rule = invariant({ kind: "monotonic", probe: "total", direction: "non-decreasing" });

    evaluateInvariants([rule], [probe("total", 10n)], history);
    expect(evaluateInvariants([rule], [probe("total", 20n)], history)[0].passed).toBe(true);
    expect(evaluateInvariants([rule], [probe("total", 15n)], history)[0].passed).toBe(false);
  });

  test("non-increasing is the mirror of non-decreasing", () => {
    const history = createInvariantHistory();
    const rule = invariant({ kind: "monotonic", probe: "total", direction: "non-increasing" });

    evaluateInvariants([rule], [probe("total", 10n)], history);
    expect(evaluateInvariants([rule], [probe("total", 5n)], history)[0].passed).toBe(true);
    expect(evaluateInvariants([rule], [probe("total", 6n)], history)[0].passed).toBe(false);
  });
});

describe("evaluateInvariants — failure handling", () => {
  test("a failed probe read fails the invariant loudly", () => {
    const [result] = evaluateInvariants(
      [invariant({ kind: "equals", left: "a", right: "b" })],
      [{ key: "a", error: "execution reverted" }, probe("b", 1n)],
      createInvariantHistory()
    );

    expect(result.passed).toBe(false);
    expect(result.message).toContain("execution reverted");
  });

  test("a missing probe fails rather than silently passing", () => {
    const [result] = evaluateInvariants(
      [invariant({ kind: "boolean", probe: "absent", expected: true })],
      [],
      createInvariantHistory()
    );

    expect(result.passed).toBe(false);
    expect(result.message).toContain("was not read");
  });

  test("non-numeric operands fail instead of comparing as strings", () => {
    const [result] = evaluateInvariants(
      [invariant({ kind: "equals", left: "a", right: "b" })],
      [probe("a", { nested: true }), probe("b", 1n)],
      createInvariantHistory()
    );

    expect(result.passed).toBe(false);
  });

  test("a failed probe does not poison history for later steps", () => {
    const history = createInvariantHistory();
    const rule = invariant({ kind: "monotonic", probe: "total", direction: "non-decreasing" });

    evaluateInvariants([rule], [{ key: "total", error: "rpc down" }], history);
    // Nothing was recorded, so the next reading becomes the baseline.
    expect(evaluateInvariants([rule], [probe("total", 5n)], history)[0].passed).toBe(true);
    expect(evaluateInvariants([rule], [probe("total", 4n)], history)[0].passed).toBe(false);
  });

  test("disabled invariants are not evaluated", () => {
    const results = evaluateInvariants(
      [invariant({ kind: "boolean", probe: "paused", expected: false }, { enabled: false })],
      [probe("paused", true)],
      createInvariantHistory()
    );

    expect(results).toHaveLength(0);
  });

  test("results are labelled so a break is unmistakable in a report", () => {
    const [result] = evaluateInvariants(
      [invariant({ kind: "boolean", probe: "paused", expected: false })],
      [probe("paused", true)],
      createInvariantHistory()
    );

    expect(result.kind).toBe("contract-invariant");
    expect(result.label).toBe("Invariant: supply is backed");
  });
});

describe("requiredProbes", () => {
  test("de-duplicates by key across invariants and skips disabled ones", () => {
    const shared = { key: "total", functionSignature: "totalSupply()", inputs: {} };
    const probes = requiredProbes([
      invariant({ kind: "boolean", probe: "total", expected: true }, { id: "a", probes: [shared] }),
      invariant({ kind: "boolean", probe: "total", expected: true }, { id: "b", probes: [shared] }),
      invariant(
        { kind: "boolean", probe: "off", expected: true },
        { id: "c", enabled: false, probes: [{ key: "off", functionSignature: "paused()", inputs: {} }] }
      ),
    ]);

    expect(probes.map((entry) => entry.key)).toEqual(["total"]);
  });
});
