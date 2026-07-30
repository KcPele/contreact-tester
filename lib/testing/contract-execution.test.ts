import { describe, expect, test } from "vitest";
import {
  BaseError,
  ContractFunctionRevertedError,
  encodeAbiParameters,
  encodeErrorResult,
  encodeEventTopics,
  type Abi,
} from "viem";
import {
  decodeContractLogs,
  decodeRevert,
  prepareContractCall,
  requiredConfirmations,
  type ContractExecutionInput,
} from "./contract-execution";
import type { ContractTestCase } from "./contract-types";

const ADDRESS = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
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
    name: "deposit",
    stateMutability: "payable",
    inputs: [],
    outputs: [],
  },
  {
    type: "event",
    name: "Transfer",
    inputs: [
      { name: "from", type: "address", indexed: true },
      { name: "to", type: "address", indexed: true },
      { name: "value", type: "uint256", indexed: false },
    ],
  },
  {
    type: "error",
    name: "InsufficientBalance",
    inputs: [
      { name: "balance", type: "uint256" },
      { name: "needed", type: "uint256" },
    ],
  },
  {
    type: "error",
    name: "Error",
    inputs: [{ name: "message", type: "string" }],
  },
] as unknown as Abi;

function testCase(overrides: Partial<ContractTestCase> = {}): ContractTestCase {
  return {
    id: "case-1",
    contractId: "contract-1",
    name: "case",
    enabled: true,
    functionSignature: "transfer(address,uint256)",
    inputs: { "0": ADDRESS, "1": "1000" },
    arrayCounts: {},
    mode: "read",
    caller: { kind: "anonymous" },
    blockTag: "latest",
    assertions: [],
    source: "manual",
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
    ...overrides,
  };
}

function execInput(overrides: Partial<ContractExecutionInput> = {}): ContractExecutionInput {
  const resolved = overrides.testCase ?? testCase();
  return {
    client: {} as never,
    contract: { address: ADDRESS, abi: ERC20_ABI },
    testCase: resolved,
    fn: ERC20_ABI[0] as never,
    confirmations: 1,
    ...overrides,
  };
}

describe("decodeRevert", () => {
  test("decodes a custom error with args", () => {
    const error = new ContractFunctionRevertedError({
      abi: ERC20_ABI,
      data: encodeErrorResult({
        abi: ERC20_ABI,
        errorName: "InsufficientBalance",
        args: [500n, 1000n],
      }),
      functionName: "transfer",
    });
    const wrapped = new BaseError("execution failed", { cause: error });

    const revert = decodeRevert(wrapped);
    expect(revert?.errorName).toBe("InsufficientBalance");
    expect(revert?.reason).toContain("InsufficientBalance");
  });

  test("decodes a string revert reason", () => {
    const error = new ContractFunctionRevertedError({
      abi: ERC20_ABI,
      data: encodeErrorResult({
        abi: ERC20_ABI,
        errorName: "Error",
        args: ["ERC20: transfer amount exceeds balance"],
      }),
      functionName: "transfer",
    });
    const revert = decodeRevert(error);
    expect(revert?.reason).toContain("exceeds balance");
    expect(revert?.errorName).toBeUndefined();
  });

  test("returns null for non-revert errors", () => {
    expect(decodeRevert(new BaseError("network down"))).toBeNull();
    expect(decodeRevert(new Error("boom"))).toBeNull();
    expect(decodeRevert("boom")).toBeNull();
  });
});

describe("prepareContractCall", () => {
  test("coerces stored strings into typed args", () => {
    const prepared = prepareContractCall(execInput());
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.args).toEqual([ADDRESS, 1000n]);
      expect(prepared.value).toBe(0n);
      expect(prepared.account).toBeUndefined();
    }
  });

  test("rejects invalid stored inputs with the field label", () => {
    const prepared = prepareContractCall(
      execInput({ testCase: testCase({ inputs: { "0": "0x1234", "1": "1000" } }) })
    );
    expect(prepared.ok).toBe(false);
    if (!prepared.ok) expect(prepared.error).toContain("to");
  });

  test("rejects value on non-payable functions and on reads", () => {
    const nonPayable = prepareContractCall(
      execInput({ testCase: testCase({ value: "0.1", mode: "simulate" }) })
    );
    expect(nonPayable.ok).toBe(false);

    const payable = ERC20_ABI[1];
    const readWithValue = prepareContractCall(
      execInput({
        testCase: testCase({
          functionSignature: "deposit()",
          inputs: {},
          value: "0.1",
          mode: "read",
        }),
        fn: payable as never,
      })
    );
    expect(readWithValue.ok).toBe(false);
    if (!readWithValue.ok) expect(readWithValue.error).toContain("Reads cannot carry");
  });

  test("parses native value, gas limit, and pinned block", () => {
    const prepared = prepareContractCall(
      execInput({
        testCase: testCase({
          functionSignature: "deposit()",
          inputs: {},
          value: "0.01",
          gasLimit: "100000",
          blockTag: { blockNumber: "42000000" },
          mode: "simulate",
        }),
        fn: ERC20_ABI[1] as never,
      })
    );
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.value).toBe(10n ** 16n);
      expect(prepared.gas).toBe(100000n);
      expect(prepared.blockNumber).toBe(42000000n);
    }
  });

  test("rejects a pinned block on writes", () => {
    const prepared = prepareContractCall(
      execInput({
        testCase: testCase({ mode: "write", blockTag: { blockNumber: "1" }, caller: { kind: "connected-wallet" } }),
      })
    );
    expect(prepared.ok).toBe(false);
    if (!prepared.ok) expect(prepared.error).toContain("historical block");
  });

  test("resolves caller identity per mode", () => {
    const impersonatedWrite = prepareContractCall(
      execInput({
        testCase: testCase({ mode: "write", caller: { kind: "impersonated", address: ADDRESS } }),
      })
    );
    expect(impersonatedWrite.ok).toBe(false);

    const walletMissing = prepareContractCall(
      execInput({ testCase: testCase({ mode: "write", caller: { kind: "connected-wallet" } }) })
    );
    expect(walletMissing.ok).toBe(false);
    if (!walletMissing.ok) expect(walletMissing.error).toContain("no wallet is connected");

    const walletPresent = prepareContractCall(
      execInput({
        testCase: testCase({ mode: "write", caller: { kind: "connected-wallet" } }),
        connectedAccount: ADDRESS,
      })
    );
    expect(walletPresent.ok).toBe(true);
    if (walletPresent.ok) expect(walletPresent.account).toBe(ADDRESS);

    const anonymousWrite = prepareContractCall(
      execInput({ testCase: testCase({ mode: "write", caller: { kind: "anonymous" } }) })
    );
    expect(anonymousWrite.ok).toBe(false);
  });
});

describe("requiredConfirmations", () => {
  test("takes the max enabled receipt-confirmations-min, defaulting to 1", () => {
    expect(requiredConfirmations(testCase())).toBe(1);
    const withAssertions = testCase({
      assertions: [
        { id: "1", kind: "receipt-confirmations-min", label: "", enabled: true, config: { min: 3 } },
        { id: "2", kind: "receipt-confirmations-min", label: "", enabled: true, config: { min: 5 } },
        { id: "3", kind: "receipt-confirmations-min", label: "", enabled: false, config: { min: 12 } },
      ],
    });
    expect(requiredConfirmations(withAssertions)).toBe(5);
  });
});

describe("decodeContractLogs", () => {
  test("decodes logs with the contract ABI and passes others through", () => {
    const topics = encodeEventTopics({
      abi: ERC20_ABI,
      eventName: "Transfer",
      args: { from: ADDRESS, to: ADDRESS },
    });
    const data = encodeAbiParameters([{ type: "uint256" }], [1000n]);
    const logs = decodeContractLogs(
      [
        { address: ADDRESS, topics, data },
        { address: ADDRESS, topics: ["0xdeadbeef00000000000000000000000000000000000000000000000000000000"], data: "0x" },
      ] as never,
      ERC20_ABI
    );

    expect(logs[0].name).toBe("Transfer");
    expect(logs[0].args?.value).toBe(1000n);
    expect(logs[1].name).toBeUndefined();
  });
});
