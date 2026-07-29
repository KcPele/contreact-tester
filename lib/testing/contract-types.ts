import type { JsonValue } from "./types";

/**
 * The contract test case model. It mirrors `ApiTestCase` so runs and reports
 * reuse one surface (`ApiTestRun` / `TestCaseRunResult` from `./types`),
 * while the target, inputs, and assertions are ABI-shaped.
 */

export type ContractExecutionMode =
  /** eth_call — no state change, no signer required. */
  | "read"
  /** Simulated transaction — sees events/gas/would-revert, nothing is mined. */
  | "simulate"
  /** Real transaction — requires explicit per-run opt-in (see Step 2.3). */
  | "write";

export type ContractCaller =
  /** No `from` address — the anonymous view of the contract. */
  | { kind: "anonymous" }
  /** The wallet connected in the browser session. */
  | { kind: "connected-wallet" }
  /** A fixed `from` address — valid for read and simulation. */
  | { kind: "impersonated"; address: `0x${string}` };

export type ContractBlockTag =
  | "latest"
  /** Pinned block height as a decimal string, for reproducible reads. */
  | { blockNumber: string };

/** Observed type of a decoded return value, for `return-type` assertions. */
export type ContractValueType =
  | "integer"
  | "address"
  | "boolean"
  | "string"
  | "bytes"
  | "array"
  | "tuple";

/** What a state-delta assertion observes before and after the tested call. */
export type ContractStateDeltaTarget =
  /** A zero-input view function on the same contract. */
  | { kind: "return-value"; signature: string }
  /** The native-token balance of an address. */
  | { kind: "native-balance"; address: `0x${string}` };

export type ContractAssertionKind =
  // Return value
  | "return-equals"
  | "return-in"
  | "return-type"
  | "return-numeric-gt"
  | "return-numeric-gte"
  | "return-numeric-lt"
  | "return-numeric-lte"
  | "return-numeric-between"
  // Revert behaviour
  | "reverts"
  | "does-not-revert"
  | "revert-error-name"
  | "revert-error-args"
  | "revert-reason-contains"
  // Events
  | "event-emitted"
  | "event-absent"
  | "event-count"
  | "event-arg-equals"
  | "event-sequence"
  // State delta
  | "state-delta-direction"
  | "state-delta-equals"
  // Gas
  | "gas-under"
  // Receipt
  | "receipt-status"
  | "receipt-confirmations-min"
  | "receipt-log-count"
  // ABI shape (static — evaluated against the ABI, no RPC call)
  | "abi-function-exists"
  | "abi-function-mutability"
  | "abi-function-selector";

/**
 * `path` fields address within a decoded return value: a positional output
 * ("0", "1"), a named output ("owner"), or a nested member ("0.spender").
 * Absent path means the whole decoded result.
 */
export type ContractAssertionConfigMap = {
  "return-equals": { path?: string; value: JsonValue };
  "return-in": { path?: string; values: JsonValue[] };
  "return-type": { path?: string; valueType: ContractValueType };
  "return-numeric-gt": { path?: string; value: string };
  "return-numeric-gte": { path?: string; value: string };
  "return-numeric-lt": { path?: string; value: string };
  "return-numeric-lte": { path?: string; value: string };
  "return-numeric-between": {
    path?: string;
    min: string;
    max: string;
    inclusiveMin?: boolean;
    inclusiveMax?: boolean;
  };
  "reverts": Record<string, never>;
  "does-not-revert": Record<string, never>;
  /** Exact custom-error name, e.g. "InsufficientBalance". */
  "revert-error-name": { name: string };
  /** Custom-error name plus a subset of its decoded args. */
  "revert-error-args": { name: string; args: Record<string, JsonValue> };
  /** Substring match against the human-readable revert reason. */
  "revert-reason-contains": { text: string; caseSensitive?: boolean };
  "event-emitted": { name: string };
  "event-absent": { name: string };
  "event-count": { name: string; count: number };
  /** Matches the Nth (default first) emitted event with this name. */
  "event-arg-equals": {
    name: string;
    arg: string;
    value: JsonValue;
    occurrence?: number;
  };
  /** The emitted event names must contain this ordered subsequence. */
  "event-sequence": { names: string[] };
  "state-delta-direction": {
    target: ContractStateDeltaTarget;
    direction: "increases" | "decreases" | "unchanged" | "changes";
  };
  /** Exact signed delta as a decimal string, e.g. "-1000" or "0.5". */
  "state-delta-equals": { target: ContractStateDeltaTarget; delta: string };
  /** Gas used must stay under this budget (decimal string, gas units). */
  "gas-under": { max: string };
  "receipt-status": { status: "success" | "reverted" };
  "receipt-confirmations-min": { min: number };
  "receipt-log-count": { min?: number; max?: number };
  "abi-function-exists": { signature: string };
  "abi-function-mutability": {
    signature: string;
    expected: "view" | "pure" | "nonpayable" | "payable";
  };
  "abi-function-selector": { signature: string; selector: `0x${string}` };
};

export type ContractAssertion = {
  [Kind in ContractAssertionKind]: {
    id: string;
    kind: Kind;
    label: string;
    enabled: boolean;
    config: ContractAssertionConfigMap[Kind];
  };
}[ContractAssertionKind];

export type ContractTestCase = {
  id: string;
  contractId: string;
  name: string;
  description?: string;
  enabled: boolean;
  /** Canonical signature as produced by viem's `toFunctionSignature`. */
  functionSignature: string;
  /** Leaf-path → raw input string — the same shape the ABI form produces. */
  inputs: Record<string, string>;
  /** Row counts for dynamic-array parameters (path → count). */
  arrayCounts: Record<string, number>;
  mode: ContractExecutionMode;
  caller: ContractCaller;
  /** Decimal native-token amount for payable functions; absent means 0. */
  value?: string;
  /** Gas limit in gas units as a decimal string; absent means node estimate. */
  gasLimit?: string;
  blockTag: ContractBlockTag;
  assertions: ContractAssertion[];
  source: "manual" | "generated";
  createdAt: string;
  updatedAt: string;
};

/** An ordered group of contract cases — the unit invariants evaluate across. */
export type ContractTestSuite = {
  id: string;
  contractId: string;
  name: string;
  description?: string;
  testCaseIds: string[];
  stopOnFailure: boolean;
  createdAt: string;
  updatedAt: string;
};
