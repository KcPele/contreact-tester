import { describe, expect, test } from "vitest";
import type { ContractAssertionKind } from "./contract-types";
import {
  contractAssertionSchema,
  contractTestCaseSchema,
  contractTestSuiteSchema,
} from "./contract-schema";

const ADDRESS = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";

const minimalAssertionConfigs: Record<ContractAssertionKind, unknown> = {
  "return-equals": { value: "1000" },
  "return-in": { values: ["1", "2"] },
  "return-type": { valueType: "integer" },
  "return-numeric-gt": { value: "0" },
  "return-numeric-gte": { value: "0" },
  "return-numeric-lt": { value: "10" },
  "return-numeric-lte": { value: "10" },
  "return-numeric-between": { min: "0", max: "10" },
  "reverts": {},
  "does-not-revert": {},
  "revert-error-name": { name: "InsufficientBalance" },
  "revert-error-args": { name: "InsufficientBalance", args: { balance: "5" } },
  "revert-reason-contains": { text: "insufficient" },
  "event-emitted": { name: "Transfer" },
  "event-absent": { name: "Paused" },
  "event-count": { name: "Transfer", count: 1 },
  "event-arg-equals": { name: "Transfer", arg: "to", value: ADDRESS },
  "event-sequence": { names: ["Approval", "Transfer"] },
  "state-delta-direction": {
    target: { kind: "return-value", signature: "totalSupply()" },
    direction: "unchanged",
  },
  "state-delta-equals": {
    target: { kind: "native-balance", address: ADDRESS },
    delta: "-1000",
  },
  "gas-under": { max: "100000" },
  "receipt-status": { status: "success" },
  "receipt-confirmations-min": { min: 1 },
  "receipt-log-count": { min: 1 },
  "abi-function-exists": { signature: "transfer(address,uint256)" },
  "abi-function-mutability": {
    signature: "transfer(address,uint256)",
    expected: "nonpayable",
  },
  "abi-function-selector": {
    signature: "transfer(address,uint256)",
    selector: "0xa9059cbb",
  },
};

describe("contractAssertionSchema", () => {
  test.each(Object.entries(minimalAssertionConfigs))(
    "accepts a minimal %s assertion",
    (kind, config) => {
      const result = contractAssertionSchema.safeParse({
        id: "a-1",
        kind,
        label: "label",
        enabled: true,
        config,
      });
      expect(result.success).toBe(true);
    }
  );

  test("covers every kind in the type union", () => {
    // If a kind is added to the union without a schema entry, this test's
    // Record<ContractAssertionKind, unknown> stops type-checking.
    expect(Object.keys(minimalAssertionConfigs)).toHaveLength(27);
  });

  test("rejects an unknown kind", () => {
    expect(
      contractAssertionSchema.safeParse({
        id: "a-1",
        kind: "return-magic",
        label: "x",
        enabled: true,
        config: {},
      }).success
    ).toBe(false);
  });

  test("rejects a non-decimal numeric bound", () => {
    expect(
      contractAssertionSchema.safeParse({
        id: "a-1",
        kind: "return-numeric-gt",
        label: "x",
        enabled: true,
        config: { value: "1e3" },
      }).success
    ).toBe(false);
  });

  test("rejects a malformed selector", () => {
    expect(
      contractAssertionSchema.safeParse({
        id: "a-1",
        kind: "abi-function-selector",
        label: "x",
        enabled: true,
        config: { signature: "transfer(address,uint256)", selector: "a9059cbb" },
      }).success
    ).toBe(false);
  });
});

describe("contractTestCaseSchema", () => {
  const valid = {
    id: "case-1",
    contractId: "contract-1",
    name: "balanceOf returns the treasury balance",
    enabled: true,
    functionSignature: "balanceOf(address)",
    inputs: { "0": ADDRESS },
    arrayCounts: {},
    mode: "read",
    caller: { kind: "anonymous" },
    blockTag: "latest",
    assertions: [],
    source: "manual",
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
  };

  test("accepts a valid case", () => {
    expect(contractTestCaseSchema.safeParse(valid).success).toBe(true);
  });

  test("accepts tuple signatures with nested parentheses", () => {
    const result = contractTestCaseSchema.safeParse({
      ...valid,
      functionSignature: "propose((address,uint256)[],bytes)",
    });
    expect(result.success).toBe(true);
  });

  test.each([
    ["a bad signature", { functionSignature: "balanceOf" }],
    ["a bad impersonated address", {
      caller: { kind: "impersonated", address: "0x1234" },
    }],
    ["a negative native value", { value: "-1" }],
    ["a fractional gas limit", { gasLimit: "21000.5" }],
    ["a negative array count", { arrayCounts: { "1": 0 } }],
    ["an empty name", { name: "  " }],
  ])("rejects %s", (_label, patch) => {
    expect(
      contractTestCaseSchema.safeParse({ ...valid, ...patch }).success
    ).toBe(false);
  });
});

describe("contractTestSuiteSchema", () => {
  test("accepts a valid suite and rejects empty membership references", () => {
    const base = {
      id: "suite-1",
      contractId: "contract-1",
      name: "ERC20 baseline",
      testCaseIds: ["case-1"],
      stopOnFailure: false,
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
    };
    expect(contractTestSuiteSchema.safeParse(base).success).toBe(true);
    expect(
      contractTestSuiteSchema.safeParse({ ...base, testCaseIds: [""] }).success
    ).toBe(false);
  });
});
