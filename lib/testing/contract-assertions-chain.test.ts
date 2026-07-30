import { describe, expect, test } from "vitest";
import type {
  ContractAssertion,
  ContractAssertionConfigMap,
  ContractAssertionKind,
  ContractCallOutcome,
  ContractEventRecord,
  ContractReceiptRecord,
} from "./contract-types";
import {
  contractStateTargetKey,
  evaluateContractAssertion,
} from "./contract-assertions";

const TOKEN = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const ALICE = "0x00000000000000000000000000000000000000a1";

const ERC20_ABI = [
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "totalSupply",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "deposit",
    stateMutability: "payable",
    inputs: [],
    outputs: [],
  },
] as const;

const context = { abi: ERC20_ABI as never };

function assertion<K extends ContractAssertionKind>(
  kind: K,
  config: ContractAssertionConfigMap[K]
): ContractAssertion {
  return { id: "a-1", kind, label: kind, enabled: true, config } as ContractAssertion;
}

function writeOutcome(
  logs: ContractEventRecord[] = [],
  overrides: Partial<ContractReceiptRecord> = {}
): ContractCallOutcome {
  return {
    mode: "write",
    receipt: {
      status: "success",
      gasUsed: 46523n,
      confirmations: 3,
      logs,
      ...overrides,
    },
    gasUsed: overrides.gasUsed ?? 46523n,
  };
}

const transferEvent: ContractEventRecord = {
  address: TOKEN,
  name: "Transfer",
  args: { from: ALICE, to: TOKEN, value: 1000n },
};
const approvalEvent: ContractEventRecord = {
  address: TOKEN,
  name: "Approval",
  args: { owner: ALICE, spender: TOKEN, value: 500n },
};

describe("event assertions", () => {
  test("event-emitted and event-absent", () => {
    const outcome = writeOutcome([transferEvent]);
    expect(
      evaluateContractAssertion(assertion("event-emitted", { name: "Transfer" }), outcome, context).passed
    ).toBe(true);
    expect(
      evaluateContractAssertion(assertion("event-emitted", { name: "Approval" }), outcome, context).passed
    ).toBe(false);
    expect(
      evaluateContractAssertion(assertion("event-absent", { name: "Approval" }), outcome, context).passed
    ).toBe(true);
    expect(
      evaluateContractAssertion(assertion("event-absent", { name: "Transfer" }), outcome, context).passed
    ).toBe(false);
  });

  test("undecoded logs never satisfy a name match", () => {
    const outcome = writeOutcome([{ address: TOKEN }]);
    const result = evaluateContractAssertion(
      assertion("event-emitted", { name: "Transfer" }),
      outcome,
      context
    );
    expect(result.passed).toBe(false);
    expect(result.message).toContain("(undecoded)");
  });

  test("event-count counts only matching names", () => {
    const outcome = writeOutcome([transferEvent, transferEvent, approvalEvent]);
    expect(
      evaluateContractAssertion(assertion("event-count", { name: "Transfer", count: 2 }), outcome, context).passed
    ).toBe(true);
    expect(
      evaluateContractAssertion(assertion("event-count", { name: "Transfer", count: 1 }), outcome, context).passed
    ).toBe(false);
  });

  test("event-arg-equals checks the addressed occurrence", () => {
    const second: ContractEventRecord = {
      ...transferEvent,
      args: { from: ALICE, to: TOKEN, value: 2000n },
    };
    const outcome = writeOutcome([transferEvent, second, approvalEvent]);

    expect(
      evaluateContractAssertion(
        assertion("event-arg-equals", { name: "Transfer", arg: "value", value: "1000" }),
        outcome,
        context
      ).passed
    ).toBe(true);
    expect(
      evaluateContractAssertion(
        assertion("event-arg-equals", { name: "Transfer", arg: "value", value: "2000", occurrence: 1 }),
        outcome,
        context
      ).passed
    ).toBe(true);

    const outOfRange = evaluateContractAssertion(
      assertion("event-arg-equals", { name: "Transfer", arg: "value", value: "0", occurrence: 2 }),
      outcome,
      context
    );
    expect(outOfRange.passed).toBe(false);
    expect(outOfRange.message).toContain("only 2 emitted");

    const missingArg = evaluateContractAssertion(
      assertion("event-arg-equals", { name: "Transfer", arg: "memo", value: "x" }),
      outcome,
      context
    );
    expect(missingArg.passed).toBe(false);
    expect(missingArg.message).toContain('no decoded argument "memo"');
  });

  test("event-sequence requires the configured order as a subsequence", () => {
    const outcome = writeOutcome([approvalEvent, transferEvent, approvalEvent]);
    expect(
      evaluateContractAssertion(
        assertion("event-sequence", { names: ["Approval", "Transfer", "Approval"] }),
        outcome,
        context
      ).passed
    ).toBe(true);
    expect(
      evaluateContractAssertion(
        assertion("event-sequence", { names: ["Transfer", "Approval", "Approval"] }),
        outcome,
        context
      ).passed
    ).toBe(false);
  });

  test("event assertions explain themselves in simulate mode", () => {
    const outcome: ContractCallOutcome = { mode: "simulate", returnValue: true };
    const result = evaluateContractAssertion(
      assertion("event-emitted", { name: "Transfer" }),
      outcome,
      context
    );
    expect(result.passed).toBe(false);
    expect(result.message).toContain("simulation does not mine");
  });
});

describe("state delta assertions", () => {
  const target = { kind: "return-value", signature: "totalSupply()" } as const;
  const key = contractStateTargetKey(target);

  function withObservation(before: unknown, after: unknown) {
    return { abi: ERC20_ABI as never, observations: { [key]: { before, after } } };
  }

  test("reports a missing observation honestly", () => {
    const result = evaluateContractAssertion(
      assertion("state-delta-direction", { target, direction: "increases" }),
      { mode: "write" },
      context
    );
    expect(result.passed).toBe(false);
    expect(result.message).toContain("No state observation");
  });

  test("direction compares numerically when values are decimal", () => {
    expect(
      evaluateContractAssertion(
        assertion("state-delta-direction", { target, direction: "increases" }),
        { mode: "write" },
        withObservation(1000n, 1500n)
      ).passed
    ).toBe(true);
    expect(
      evaluateContractAssertion(
        assertion("state-delta-direction", { target, direction: "decreases" }),
        { mode: "write" },
        withObservation(1000n, 1500n)
      ).passed
    ).toBe(false);
    expect(
      evaluateContractAssertion(
        assertion("state-delta-direction", { target, direction: "unchanged" }),
        { mode: "write" },
        withObservation(1000n, 1000n)
      ).passed
    ).toBe(true);
    expect(
      evaluateContractAssertion(
        assertion("state-delta-direction", { target, direction: "changes" }),
        { mode: "write" },
        withObservation(1000n, 1000n)
      ).passed
    ).toBe(false);
  });

  test("non-numeric values fail direction without crashing", () => {
    const result = evaluateContractAssertion(
      assertion("state-delta-direction", { target, direction: "increases" }),
      { mode: "write" },
      withObservation("abc", "def")
    );
    expect(result.passed).toBe(false);
    expect(result.message).toContain("not numeric");
  });

  test("state-delta-equals checks the exact signed delta", () => {
    expect(
      evaluateContractAssertion(
        assertion("state-delta-equals", {
          target: { kind: "native-balance", address: ALICE },
          delta: "-0.5",
        }),
        { mode: "write" },
        {
          abi: ERC20_ABI as never,
          observations: {
            [contractStateTargetKey({ kind: "native-balance", address: ALICE })]: {
              before: "2.0",
              after: "1.5",
            },
          },
        }
      ).passed
    ).toBe(true);

    const mismatch = evaluateContractAssertion(
      assertion("state-delta-equals", { target, delta: "500" }),
      { mode: "write" },
      withObservation(1000n, 1500n)
    );
    expect(mismatch.passed).toBe(true);

    const wrong = evaluateContractAssertion(
      assertion("state-delta-equals", { target, delta: "501" }),
      { mode: "write" },
      withObservation(1000n, 1500n)
    );
    expect(wrong.passed).toBe(false);
    expect(wrong.message).toContain("observed 500");
  });
});

describe("gas assertions", () => {
  test("gas-under is strict, matching response-time-under semantics", () => {
    expect(
      evaluateContractAssertion(assertion("gas-under", { max: "46524" }), writeOutcome(), context).passed
    ).toBe(true);
    expect(
      evaluateContractAssertion(assertion("gas-under", { max: "46523" }), writeOutcome(), context).passed
    ).toBe(false);
  });

  test("missing gas measurement fails honestly", () => {
    const result = evaluateContractAssertion(
      assertion("gas-under", { max: "100000" }),
      { mode: "read", returnValue: 1n },
      context
    );
    expect(result.passed).toBe(false);
    expect(result.message).toContain("No gas measurement");
  });
});

describe("receipt assertions", () => {
  test("receipt-status", () => {
    expect(
      evaluateContractAssertion(assertion("receipt-status", { status: "success" }), writeOutcome(), context).passed
    ).toBe(true);
    const reverted = writeOutcome([], { status: "reverted" });
    expect(
      evaluateContractAssertion(assertion("receipt-status", { status: "reverted" }), reverted, context).passed
    ).toBe(true);
  });

  test("receipt-confirmations-min", () => {
    expect(
      evaluateContractAssertion(assertion("receipt-confirmations-min", { min: 3 }), writeOutcome(), context).passed
    ).toBe(true);
    expect(
      evaluateContractAssertion(assertion("receipt-confirmations-min", { min: 4 }), writeOutcome(), context).passed
    ).toBe(false);
  });

  test("receipt-log-count respects min and max", () => {
    const outcome = writeOutcome([transferEvent, approvalEvent]);
    expect(
      evaluateContractAssertion(assertion("receipt-log-count", { min: 1, max: 2 }), outcome, context).passed
    ).toBe(true);
    expect(
      evaluateContractAssertion(assertion("receipt-log-count", { max: 1 }), outcome, context).passed
    ).toBe(false);
  });

  test("receipt assertions require a mined transaction", () => {
    const result = evaluateContractAssertion(
      assertion("receipt-status", { status: "success" }),
      { mode: "read", returnValue: 1n },
      context
    );
    expect(result.passed).toBe(false);
    expect(result.message).toContain("mined write transaction");
  });
});

describe("ABI shape assertions", () => {
  test("abi-function-exists", () => {
    expect(
      evaluateContractAssertion(
        assertion("abi-function-exists", { signature: "transfer(address,uint256)" }),
        { mode: "read" },
        context
      ).passed
    ).toBe(true);
    expect(
      evaluateContractAssertion(
        assertion("abi-function-exists", { signature: "transfer(address)" }),
        { mode: "read" },
        context
      ).passed
    ).toBe(false);
  });

  test("abi-function-mutability", () => {
    expect(
      evaluateContractAssertion(
        assertion("abi-function-mutability", { signature: "deposit()", expected: "payable" }),
        { mode: "read" },
        context
      ).passed
    ).toBe(true);
    expect(
      evaluateContractAssertion(
        assertion("abi-function-mutability", { signature: "totalSupply()", expected: "payable" }),
        { mode: "read" },
        context
      ).passed
    ).toBe(false);
  });

  test("abi-function-selector computes the canonical selector", () => {
    expect(
      evaluateContractAssertion(
        assertion("abi-function-selector", {
          signature: "transfer(address,uint256)",
          selector: "0xa9059cbb",
        }),
        { mode: "read" },
        context
      ).passed
    ).toBe(true);

    const mismatch = evaluateContractAssertion(
      assertion("abi-function-selector", {
        signature: "transfer(address,uint256)",
        selector: "0xdeadbeef",
      }),
      { mode: "read" },
      context
    );
    expect(mismatch.passed).toBe(false);
    expect(mismatch.actual).toBe("0xa9059cbb");
  });
});
