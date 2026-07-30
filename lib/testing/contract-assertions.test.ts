import { describe, expect, test } from "vitest";
import type {
  ContractAssertion,
  ContractAssertionConfigMap,
  ContractAssertionKind,
  ContractCallOutcome,
} from "./contract-types";
import {
  classifyValue,
  evaluateContractAssertion,
  evaluateContractAssertions,
  resolveReturnPath,
} from "./contract-assertions";

const ADDRESS = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "who", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

function assertion<K extends ContractAssertionKind>(
  kind: K,
  config: ContractAssertionConfigMap[K],
  enabled = true
): ContractAssertion {
  return { id: "a-1", kind, label: kind, enabled: true && enabled, config } as ContractAssertion;
}

function readOutcome(returnValue: unknown): ContractCallOutcome {
  return { mode: "read", returnValue };
}

const context = { abi: ABI as never };

describe("resolveReturnPath", () => {
  test("resolves positional and named paths", () => {
    expect(resolveReturnPath([1000n, true], "0")).toEqual({ ok: true, value: 1000n });
    expect(resolveReturnPath({ owner: ADDRESS }, "owner")).toEqual({ ok: true, value: ADDRESS });
    expect(resolveReturnPath({ pair: { token0: ADDRESS } }, "pair.token0")).toEqual({
      ok: true,
      value: ADDRESS,
    });
  });

  test("reports useful failures", () => {
    const outOfRange = resolveReturnPath([1n], "3");
    expect(outOfRange.ok).toBe(false);
    if (!outOfRange.ok) expect(outOfRange.message).toContain("outside a 1-item result");

    const missingKey = resolveReturnPath({ a: 1n }, "b");
    expect(missingKey.ok).toBe(false);
    if (!missingKey.ok) expect(missingKey.message).toContain("available keys: a");

    const intoScalar = resolveReturnPath(5n, "0");
    expect(intoScalar.ok).toBe(false);
  });
});

describe("classifyValue", () => {
  test("distinguishes the observed ABI types", () => {
    expect(classifyValue(5n)).toBe("integer");
    expect(classifyValue(ADDRESS)).toBe("address");
    expect(classifyValue(ADDRESS.toLowerCase())).toBe("address");
    expect(classifyValue("0x1234")).toBe("bytes");
    expect(classifyValue("hello")).toBe("string");
    expect(classifyValue(true)).toBe("boolean");
    expect(classifyValue([1n])).toBe("array");
    expect(classifyValue({ a: 1n })).toBe("tuple");
    expect(classifyValue(null)).toBe("null");
  });
});

describe("return value assertions", () => {
  test("return-equals matches bigint against string, and addresses case-insensitively", () => {
    const numeric = evaluateContractAssertion(
      assertion("return-equals", { value: "1000" }),
      readOutcome(1000n),
      context
    );
    expect(numeric.passed).toBe(true);

    const address = evaluateContractAssertion(
      assertion("return-equals", { value: ADDRESS.toLowerCase() }),
      readOutcome(ADDRESS),
      context
    );
    expect(address.passed).toBe(true);
  });

  test("return-equals fails with expected and received in the message", () => {
    const result = evaluateContractAssertion(
      assertion("return-equals", { value: "1000" }),
      readOutcome(999n),
      context
    );
    expect(result.passed).toBe(false);
    expect(result.message).toBe("Expected 1000, received 999");
  });

  test("return-equals resolves paths and reports missing ones", () => {
    const viaPath = evaluateContractAssertion(
      assertion("return-equals", { path: "0", value: "1000" }),
      readOutcome([1000n, true]),
      context
    );
    expect(viaPath.passed).toBe(true);

    const missing = evaluateContractAssertion(
      assertion("return-equals", { path: "5", value: "1000" }),
      readOutcome([1000n, true]),
      context
    );
    expect(missing.passed).toBe(false);
    expect(missing.message).toContain("does not exist");
  });

  test("return assertions fail honestly when the call reverted", () => {
    const result = evaluateContractAssertion(
      assertion("return-equals", { value: "1000" }),
      { mode: "read", revert: { reason: "execution reverted: paused" } },
      context
    );
    expect(result.passed).toBe(false);
    expect(result.message).toContain("reverted");
    expect(result.message).toContain("no return value");
  });

  test("return-in matches any candidate", () => {
    const pass = evaluateContractAssertion(
      assertion("return-in", { values: ["1", "2", "3"] }),
      readOutcome(2n),
      context
    );
    expect(pass.passed).toBe(true);
    const fail = evaluateContractAssertion(
      assertion("return-in", { values: ["1", "3"] }),
      readOutcome(2n),
      context
    );
    expect(fail.passed).toBe(false);
  });

  test("return-type reports the observed type", () => {
    const pass = evaluateContractAssertion(
      assertion("return-type", { valueType: "integer" }),
      readOutcome(1000n),
      context
    );
    expect(pass.passed).toBe(true);

    const fail = evaluateContractAssertion(
      assertion("return-type", { valueType: "address" }),
      readOutcome(1000n),
      context
    );
    expect(fail.passed).toBe(false);
    expect(fail.message).toContain("received a integer");
  });

  test("numeric comparisons respect boundaries", () => {
    const cases = [
      ["return-numeric-gt", { value: "999" }, true],
      ["return-numeric-gt", { value: "1000" }, false],
      ["return-numeric-gte", { value: "1000" }, true],
      ["return-numeric-lt", { value: "1000" }, false],
      ["return-numeric-lte", { value: "1000" }, true],
    ] as const;
    for (const [kind, config, expected] of cases) {
      const result = evaluateContractAssertion(
        assertion(kind, config),
        readOutcome(1000n),
        context
      );
      expect(result.passed).toBe(expected);
    }
  });

  test("numeric comparisons reject non-numeric values without crashing", () => {
    const result = evaluateContractAssertion(
      assertion("return-numeric-gt", { value: "0" }),
      readOutcome("not a number"),
      context
    );
    expect(result.passed).toBe(false);
    expect(result.message).toContain("not a decimal number");

    const structured = evaluateContractAssertion(
      assertion("return-numeric-gt", { value: "0" }),
      readOutcome([1n]),
      context
    );
    expect(structured.passed).toBe(false);
    expect(structured.message).toContain("received a array");
  });

  test("return-numeric-between honors inclusivity", () => {
    const inclusive = evaluateContractAssertion(
      assertion("return-numeric-between", { min: "0", max: "1000" }),
      readOutcome(1000n),
      context
    );
    expect(inclusive.passed).toBe(true);

    const exclusive = evaluateContractAssertion(
      assertion("return-numeric-between", { min: "0", max: "1000", inclusiveMax: false }),
      readOutcome(1000n),
      context
    );
    expect(exclusive.passed).toBe(false);
  });

  test("compares uint256-scale values exactly", () => {
    const max = 2n ** 256n - 1n;
    const result = evaluateContractAssertion(
      assertion("return-equals", { value: max.toString() }),
      readOutcome(max),
      context
    );
    expect(result.passed).toBe(true);
  });
});

describe("revert assertions", () => {
  const success = readOutcome(1n);
  const reverted: ContractCallOutcome = {
    mode: "read",
    revert: {
      reason: "execution reverted: ERC20: transfer amount exceeds balance",
      errorName: "InsufficientBalance",
      errorArgs: { balance: 500n, needed: 1000n },
    },
  };

  test("reverts and does-not-revert", () => {
    expect(evaluateContractAssertion(assertion("reverts", {}), reverted, context).passed).toBe(true);
    expect(evaluateContractAssertion(assertion("reverts", {}), success, context).passed).toBe(false);
    expect(evaluateContractAssertion(assertion("does-not-revert", {}), success, context).passed).toBe(true);
    expect(evaluateContractAssertion(assertion("does-not-revert", {}), reverted, context).passed).toBe(false);
  });

  test("revert-error-name matches the decoded custom error", () => {
    expect(
      evaluateContractAssertion(assertion("revert-error-name", { name: "InsufficientBalance" }), reverted, context).passed
    ).toBe(true);
    const mismatch = evaluateContractAssertion(
      assertion("revert-error-name", { name: "Unauthorized" }),
      reverted,
      context
    );
    expect(mismatch.passed).toBe(false);
    expect(mismatch.message).toContain("InsufficientBalance");
  });

  test("revert-error-args checks a subset of decoded arguments, bigint-safe", () => {
    expect(
      evaluateContractAssertion(
        assertion("revert-error-args", { name: "InsufficientBalance", args: { balance: "500" } }),
        reverted,
        context
      ).passed
    ).toBe(true);

    const mismatch = evaluateContractAssertion(
      assertion("revert-error-args", { name: "InsufficientBalance", args: { balance: "501" } }),
      reverted,
      context
    );
    expect(mismatch.passed).toBe(false);
    expect(mismatch.message).toContain('"balance"');
  });

  test("revert-reason-contains honors case sensitivity", () => {
    expect(
      evaluateContractAssertion(
        assertion("revert-reason-contains", { text: "TRANSFER AMOUNT" }),
        reverted,
        context
      ).passed
    ).toBe(true);
    expect(
      evaluateContractAssertion(
        assertion("revert-reason-contains", { text: "TRANSFER AMOUNT", caseSensitive: true }),
        reverted,
        context
      ).passed
    ).toBe(false);
  });

  test("revert assertions fail honestly when there is no revert or no reason", () => {
    const noReason: ContractCallOutcome = { mode: "simulate", revert: {} };
    const result = evaluateContractAssertion(
      assertion("revert-reason-contains", { text: "anything" }),
      noReason,
      context
    );
    expect(result.passed).toBe(false);
    expect(result.message).toContain("without a reason");
  });
});

describe("evaluateContractAssertions", () => {
  test("skips disabled assertions and isolates evaluator crashes", () => {
    const circular: { self?: unknown } = {};
    circular.self = circular;
    const results = evaluateContractAssertions(
      [
        assertion("return-equals", { value: "1" }, false),
        assertion("return-equals", { value: "1" }),
      ],
      readOutcome(circular),
      context
    );
    expect(results).toHaveLength(1);
    expect(results[0].passed).toBe(false);
    expect(results[0].message).toContain("could not be evaluated safely");
  });
});
