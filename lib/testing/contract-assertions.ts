import { toFunctionSelector, toFunctionSignature, type Abi, type AbiFunction } from "viem";
import type { AssertionResult } from "./types";
import type {
  ContractAssertion,
  ContractAssertionContext,
  ContractCallOutcome,
  ContractEventRecord,
  ContractStateDeltaTarget,
  ContractValueType,
} from "./contract-types";
import { jsonSafeEvidence, matchesSize, expectedSize } from "./assertion-values";
import {
  chainValueEquals,
  compareDecimals,
  decimalToString,
  formatChainValue,
  isAddressLike,
  normalizeChainValue,
  subtractDecimals,
} from "./contract-values";

/** Stable key for a state-delta target — the runner gathers observations by it. */
export function contractStateTargetKey(target: ContractStateDeltaTarget): string {
  return target.kind === "return-value"
    ? `return-value:${target.signature}`
    : `native-balance:${target.address.toLowerCase()}`;
}

function makeContractAssertionResult(
  assertion: ContractAssertion,
  passed: boolean,
  actual: unknown,
  message: string,
  expected: unknown = assertion.config
): AssertionResult {
  return {
    assertionId: assertion.id,
    label: assertion.label,
    kind: assertion.kind,
    passed,
    expected: jsonSafeEvidence(normalizeChainValue(expected)),
    actual: actual === undefined ? undefined : jsonSafeEvidence(normalizeChainValue(actual)),
    message,
  };
}

type PathResolution = { ok: true; value: unknown } | { ok: false; message: string };

/** Resolve "0", "owner", or "0.spender" within a decoded return value. */
export function resolveReturnPath(value: unknown, path?: string): PathResolution {
  if (path === undefined || path === "") return { ok: true, value };
  let current: unknown = value;
  for (const segment of path.split(".")) {
    if (Array.isArray(current)) {
      const index = Number(segment);
      if (!Number.isInteger(index) || index < 0 || index >= current.length) {
        return {
          ok: false,
          message: `Output path "${path}" does not exist — "${segment}" is outside a ${current.length}-item result`,
        };
      }
      current = current[index];
    } else if (typeof current === "object" && current !== null) {
      const record = current as Record<string, unknown>;
      if (!(segment in record)) {
        return {
          ok: false,
          message: `Output path "${path}" does not exist — available keys: ${Object.keys(record).join(", ")}`,
        };
      }
      current = record[segment];
    } else {
      return {
        ok: false,
        message: `Output path "${path}" does not exist — "${segment}" meets the scalar ${formatChainValue(current)}`,
      };
    }
  }
  return { ok: true, value: current };
}

/** Observed type of a decoded value, for `return-type` assertions. */
export function classifyValue(value: unknown): ContractValueType | "null" {
  if (typeof value === "bigint") return "integer";
  if (typeof value === "number") return "integer";
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "string") {
    if (isAddressLike(value)) return "address";
    if (/^0x(?:[0-9a-fA-F]{2})*$/.test(value)) return "bytes";
    return "string";
  }
  if (Array.isArray(value)) return "array";
  if (typeof value === "object" && value !== null) return "tuple";
  return "null";
}

function withReturnValue(
  assertion: ContractAssertion,
  outcome: ContractCallOutcome,
  path: string | undefined,
  evaluate: (value: unknown) => AssertionResult
): AssertionResult {
  if (outcome.revert) {
    return makeContractAssertionResult(assertion, false, undefined,
      `The call reverted (${outcome.revert.reason ?? outcome.revert.errorName ?? "no reason given"}), so there is no return value`);
  }
  if (outcome.returnValue === undefined) {
    return makeContractAssertionResult(assertion, false, undefined,
      "No return value is available for this call");
  }
  const resolved = resolveReturnPath(outcome.returnValue, path);
  if (!resolved.ok) {
    return makeContractAssertionResult(assertion, false, undefined, resolved.message);
  }
  return evaluate(resolved.value);
}

function evaluateReturnAssertion(
  assertion: ContractAssertion,
  outcome: ContractCallOutcome
): AssertionResult {
  const config = assertion.config as { path?: string };
  switch (assertion.kind) {
    case "return-equals": {
      const { value: expected } = assertion.config;
      return withReturnValue(assertion, outcome, config.path, (actual) => {
        const passed = chainValueEquals(actual, expected);
        return makeContractAssertionResult(assertion, passed, actual, passed
          ? `Returned ${formatChainValue(actual)} as expected`
          : `Expected ${formatChainValue(expected)}, received ${formatChainValue(actual)}`);
      });
    }
    case "return-in": {
      const { values } = assertion.config;
      return withReturnValue(assertion, outcome, config.path, (actual) => {
        const passed = values.some((candidate) => chainValueEquals(actual, candidate));
        return makeContractAssertionResult(assertion, passed, actual, passed
          ? `Returned ${formatChainValue(actual)}, one of the expected values`
          : `Expected one of ${values.map(formatChainValue).join(", ")}, received ${formatChainValue(actual)}`);
      });
    }
    case "return-type": {
      const { valueType } = assertion.config;
      return withReturnValue(assertion, outcome, config.path, (actual) => {
        const observed = classifyValue(actual);
        const passed = observed === valueType;
        return makeContractAssertionResult(assertion, passed, actual, passed
          ? `Returned a ${valueType} as expected`
          : `Expected a ${valueType}, received a ${observed} (${formatChainValue(actual)})`);
      });
    }
    case "return-numeric-gt":
    case "return-numeric-gte":
    case "return-numeric-lt":
    case "return-numeric-lte": {
      const { value: bound } = assertion.config;
      const operator = { "return-numeric-gt": ">", "return-numeric-gte": ">=",
        "return-numeric-lt": "<", "return-numeric-lte": "<=" }[assertion.kind];
      return withReturnValue(assertion, outcome, config.path, (actual) => {
        if (typeof actual !== "bigint" && typeof actual !== "number" && typeof actual !== "string") {
          return makeContractAssertionResult(assertion, false, actual,
            `Expected a numeric value, received a ${classifyValue(actual)}`);
        }
        const order = compareDecimals(actual, bound);
        if (order === null) {
          return makeContractAssertionResult(assertion, false, actual,
            `${formatChainValue(actual)} is not a decimal number`);
        }
        const passed = assertion.kind === "return-numeric-gt" ? order === 1
          : assertion.kind === "return-numeric-gte" ? order !== -1
          : assertion.kind === "return-numeric-lt" ? order === -1
          : order !== 1;
        return makeContractAssertionResult(assertion, passed, actual, passed
          ? `Returned ${formatChainValue(actual)} (${operator} ${bound})`
          : `Expected a value ${operator} ${bound}, received ${formatChainValue(actual)}`);
      });
    }
    case "return-numeric-between": {
      const { min, max, inclusiveMin = true, inclusiveMax = true } = assertion.config;
      return withReturnValue(assertion, outcome, config.path, (actual) => {
        if (typeof actual !== "bigint" && typeof actual !== "number" && typeof actual !== "string") {
          return makeContractAssertionResult(assertion, false, actual,
            `Expected a numeric value, received a ${classifyValue(actual)}`);
        }
        const lower = compareDecimals(actual, min);
        const upper = compareDecimals(actual, max);
        if (lower === null || upper === null) {
          return makeContractAssertionResult(assertion, false, actual,
            `${formatChainValue(actual)} is not a decimal number`);
        }
        const passed =
          (inclusiveMin ? lower !== -1 : lower === 1) &&
          (inclusiveMax ? upper !== 1 : upper === -1);
        const range = `${inclusiveMin ? "[" : "("}${min}, ${max}${inclusiveMax ? "]" : ")"}`;
        return makeContractAssertionResult(assertion, passed, actual, passed
          ? `Returned ${formatChainValue(actual)} within ${range}`
          : `Expected a value in ${range}, received ${formatChainValue(actual)}`);
      });
    }
    default:
      return makeContractAssertionResult(assertion, false, undefined,
        `Assertion kind ${assertion.kind} has no return-value evaluator`);
  }
}

function evaluateRevertAssertion(
  assertion: ContractAssertion,
  outcome: ContractCallOutcome
): AssertionResult {
  const { revert } = outcome;
  switch (assertion.kind) {
    case "reverts":
      return makeContractAssertionResult(assertion, revert !== undefined, undefined, revert
        ? `Reverted as expected (${revert.reason ?? revert.errorName ?? "no reason given"})`
        : "Expected the call to revert, but it succeeded");
    case "does-not-revert":
      return makeContractAssertionResult(assertion, revert === undefined, undefined, revert
        ? `Expected the call to succeed, but it reverted (${revert.reason ?? revert.errorName ?? "no reason given"})`
        : "Did not revert");
    case "revert-error-name": {
      const { name } = assertion.config;
      if (!revert) {
        return makeContractAssertionResult(assertion, false, undefined,
          `Expected a ${name} revert, but the call succeeded`);
      }
      if (!revert.errorName) {
        return makeContractAssertionResult(assertion, false, revert.reason,
          `Reverted without a decodable custom error (${revert.reason ?? "no reason given"})`);
      }
      const passed = revert.errorName === name;
      return makeContractAssertionResult(assertion, passed, revert.errorName, passed
        ? `Reverted with ${name} as expected`
        : `Expected the custom error ${name}, reverted with ${revert.errorName}`);
    }
    case "revert-error-args": {
      const { name, args } = assertion.config;
      if (!revert) {
        return makeContractAssertionResult(assertion, false, undefined,
          `Expected a ${name} revert, but the call succeeded`);
      }
      if (revert.errorName !== name) {
        return makeContractAssertionResult(assertion, false, revert.errorName ?? revert.reason,
          `Expected the custom error ${name}, reverted with ${revert.errorName ?? "an undecodable error"}`);
      }
      const mismatch = Object.entries(args).find(
        ([key, value]) => !chainValueEquals(revert.errorArgs?.[key], value)
      );
      const passed = mismatch === undefined;
      return makeContractAssertionResult(assertion, passed, revert.errorArgs, passed
        ? `Reverted with ${name} and the expected arguments`
        : `Custom error argument "${mismatch![0]}" was ${formatChainValue(revert.errorArgs?.[mismatch![0]])}, expected ${formatChainValue(mismatch![1])}`);
    }
    case "revert-reason-contains": {
      const { text, caseSensitive = false } = assertion.config;
      if (!revert?.reason) {
        return makeContractAssertionResult(assertion, false, revert?.errorName,
          revert
            ? "Reverted without a reason string to match against"
            : `Expected a revert mentioning "${text}", but the call succeeded`);
      }
      const haystack = caseSensitive ? revert.reason : revert.reason.toLowerCase();
      const needle = caseSensitive ? text : text.toLowerCase();
      const passed = haystack.includes(needle);
      return makeContractAssertionResult(assertion, passed, revert.reason, passed
        ? `Revert reason mentions "${text}"`
        : `Revert reason does not mention "${text}": ${revert.reason}`);
    }
    default:
      return makeContractAssertionResult(assertion, false, undefined,
        `Assertion kind ${assertion.kind} has no revert evaluator`);
  }
}

function withReceiptLogs(
  assertion: ContractAssertion,
  outcome: ContractCallOutcome,
  evaluate: (logs: ContractEventRecord[]) => AssertionResult
): AssertionResult {
  if (!outcome.receipt) {
    return makeContractAssertionResult(assertion, false, undefined,
      `No transaction receipt is available — ${outcome.mode === "simulate"
        ? "simulation does not mine the transaction, so no events were emitted"
        : "events are only available once a write transaction is mined"}`);
  }
  return evaluate(outcome.receipt.logs);
}

function evaluateEventAssertion(
  assertion: ContractAssertion,
  outcome: ContractCallOutcome
): AssertionResult {
  const config = assertion.config as { name: string };
  switch (assertion.kind) {
    case "event-emitted":
      return withReceiptLogs(assertion, outcome, (logs) => {
        const passed = logs.some((log) => log.name === config.name);
        return makeContractAssertionResult(assertion, passed, logs.map((log) => log.name ?? null), passed
          ? `Emitted ${config.name}`
          : `Expected ${config.name} to be emitted; emitted: ${logs.map((log) => log.name ?? "(undecoded)").join(", ") || "none"}`);
      });
    case "event-absent":
      return withReceiptLogs(assertion, outcome, (logs) => {
        const passed = !logs.some((log) => log.name === config.name);
        return makeContractAssertionResult(assertion, passed, logs.map((log) => log.name ?? null), passed
          ? `${config.name} was not emitted`
          : `Expected ${config.name} not to be emitted, but it was`);
      });
    case "event-count": {
      const { count } = assertion.config;
      return withReceiptLogs(assertion, outcome, (logs) => {
        const actual = logs.filter((log) => log.name === config.name).length;
        const passed = actual === count;
        return makeContractAssertionResult(assertion, passed, actual, passed
          ? `Emitted ${config.name} exactly ${count} time${count === 1 ? "" : "s"}`
          : `Expected ${config.name} ${count} time${count === 1 ? "" : "s"}, emitted ${actual}`);
      });
    }
    case "event-arg-equals": {
      const { arg, value, occurrence = 0 } = assertion.config;
      return withReceiptLogs(assertion, outcome, (logs) => {
        const matching = logs.filter((log) => log.name === config.name);
        if (occurrence >= matching.length) {
          return makeContractAssertionResult(assertion, false, matching.length,
            `Expected a ${config.name} event #${occurrence + 1}, but only ${matching.length} emitted`);
        }
        const event = matching[occurrence];
        if (!event.args || !(arg in event.args)) {
          return makeContractAssertionResult(assertion, false, event.args,
            `The ${config.name} event has no decoded argument "${arg}"`);
        }
        const actual = event.args[arg];
        const passed = chainValueEquals(actual, value);
        return makeContractAssertionResult(assertion, passed, actual, passed
          ? `${config.name}.${arg} was ${formatChainValue(actual)} as expected`
          : `Expected ${config.name}.${arg} to equal ${formatChainValue(value)}, received ${formatChainValue(actual)}`);
      });
    }
    case "event-sequence": {
      const { names } = assertion.config;
      return withReceiptLogs(assertion, outcome, (logs) => {
        const emitted = logs.map((log) => log.name);
        let cursor = 0;
        for (const name of emitted) {
          if (name === names[cursor]) cursor += 1;
          if (cursor === names.length) break;
        }
        const passed = cursor === names.length;
        return makeContractAssertionResult(assertion, passed, emitted, passed
          ? `Emitted the sequence ${names.join(" → ")}`
          : `Expected the sequence ${names.join(" → ")}; emitted: ${emitted.map((n) => n ?? "(undecoded)").join(" → ") || "none"}`);
      });
    }
    default:
      return makeContractAssertionResult(assertion, false, undefined,
        `Assertion kind ${assertion.kind} has no event evaluator`);
  }
}

function evaluateStateDeltaAssertion(
  assertion: ContractAssertion,
  context: ContractAssertionContext
): AssertionResult {
  const config = assertion.config as { target: ContractStateDeltaTarget };
  const key = contractStateTargetKey(config.target);
  const observation = context.observations?.[key];
  if (!observation) {
    return makeContractAssertionResult(assertion, false, undefined,
      `No state observation was recorded for ${key}`);
  }
  const { before, after } = observation;
  switch (assertion.kind) {
    case "state-delta-direction": {
      const { direction } = assertion.config;
      if (direction === "unchanged" || direction === "changes") {
        const equal = chainValueEquals(before, after);
        const passed = direction === "unchanged" ? equal : !equal;
        return makeContractAssertionResult(assertion, passed, { before: normalizeChainValue(before), after: normalizeChainValue(after) }, passed
          ? direction === "unchanged" ? "State was unchanged" : "State changed as expected"
          : direction === "unchanged"
            ? `Expected unchanged state, but it moved from ${formatChainValue(before)} to ${formatChainValue(after)}`
            : "Expected a state change, but the value was unchanged");
      }
      const order = decimalOrder(after, before);
      if (order === null) {
        return makeContractAssertionResult(assertion, false, { before: normalizeChainValue(before), after: normalizeChainValue(after) },
          `State values are not numeric: ${formatChainValue(before)} → ${formatChainValue(after)}`);
      }
      const passed = direction === "increases" ? order === 1 : order === -1;
      const verb = direction === "increases" ? "increase" : "decrease";
      return makeContractAssertionResult(assertion, passed, { before: normalizeChainValue(before), after: normalizeChainValue(after) }, passed
        ? `State ${verb}d as expected (${formatChainValue(before)} → ${formatChainValue(after)})`
        : `Expected state to ${verb}, moved ${formatChainValue(before)} → ${formatChainValue(after)}`);
    }
    case "state-delta-equals": {
      const { delta } = assertion.config;
      const difference = isDecimalish(after) && isDecimalish(before)
        ? subtractDecimals(after, before)
        : null;
      if (difference === null) {
        return makeContractAssertionResult(assertion, false, { before: normalizeChainValue(before), after: normalizeChainValue(after) },
          `State values are not numeric: ${formatChainValue(before)} → ${formatChainValue(after)}`);
      }
      const actual = decimalToString(difference);
      const passed = compareDecimals(actual, delta) === 0;
      return makeContractAssertionResult(assertion, passed, actual, passed
        ? `State moved by exactly ${delta}`
        : `Expected a state delta of ${delta}, observed ${actual}`);
    }
    default:
      return makeContractAssertionResult(assertion, false, undefined,
        `Assertion kind ${assertion.kind} has no state-delta evaluator`);
  }
}

function evaluateGasAssertion(
  assertion: ContractAssertion,
  outcome: ContractCallOutcome
): AssertionResult {
  if (assertion.kind !== "gas-under") {
    return makeContractAssertionResult(assertion, false, undefined,
      `Assertion kind ${assertion.kind} has no gas evaluator`);
  }
  const { max } = assertion.config;
  if (outcome.gasUsed === undefined) {
    return makeContractAssertionResult(assertion, false, undefined,
      "No gas measurement is available for this call");
  }
  const order = compareDecimals(outcome.gasUsed, max);
  const passed = order === -1;
  return makeContractAssertionResult(assertion, passed, outcome.gasUsed.toString(), passed
    ? `Used ${outcome.gasUsed.toString()} gas, under the ${max} budget`
    : `Expected gas under ${max}, used ${outcome.gasUsed.toString()}`);
}

function evaluateReceiptAssertion(
  assertion: ContractAssertion,
  outcome: ContractCallOutcome
): AssertionResult {
  const { receipt } = outcome;
  if (!receipt) {
    return makeContractAssertionResult(assertion, false, undefined,
      `No transaction receipt is available — receipt assertions require a mined write transaction`);
  }
  switch (assertion.kind) {
    case "receipt-status": {
      const { status } = assertion.config;
      const passed = receipt.status === status;
      return makeContractAssertionResult(assertion, passed, receipt.status, passed
        ? `Receipt status is ${status}`
        : `Expected receipt status ${status}, received ${receipt.status}`);
    }
    case "receipt-confirmations-min": {
      const { min } = assertion.config;
      const passed = receipt.confirmations >= min;
      return makeContractAssertionResult(assertion, passed, receipt.confirmations, passed
        ? `Confirmed with ${receipt.confirmations} confirmations`
        : `Expected at least ${min} confirmations, observed ${receipt.confirmations}`);
    }
    case "receipt-log-count": {
      const { min, max } = assertion.config;
      const passed = matchesSize(receipt.logs.length, min, max);
      return makeContractAssertionResult(assertion, passed, receipt.logs.length, passed
        ? `Receipt carries ${receipt.logs.length} logs`
        : `Expected ${expectedSize(min, max)} logs, received ${receipt.logs.length}`);
    }
    default:
      return makeContractAssertionResult(assertion, false, undefined,
        `Assertion kind ${assertion.kind} has no receipt evaluator`);
  }
}

function isDecimalish(value: unknown): value is string | number | bigint {
  return typeof value === "string" || typeof value === "number" || typeof value === "bigint";
}

function decimalOrder(a: unknown, b: unknown): -1 | 0 | 1 | null {
  return isDecimalish(a) && isDecimalish(b) ? compareDecimals(a, b) : null;
}

function findAbiFunction(abi: Abi, signature: string): AbiFunction | undefined {
  return abi.find(
    (item): item is AbiFunction =>
      item.type === "function" && toFunctionSignature(item) === signature
  );
}

function evaluateAbiShapeAssertion(
  assertion: ContractAssertion,
  context: ContractAssertionContext
): AssertionResult {
  const config = assertion.config as { signature: string };
  const fn = findAbiFunction(context.abi, config.signature);
  switch (assertion.kind) {
    case "abi-function-exists":
      return makeContractAssertionResult(assertion, fn !== undefined, undefined, fn
        ? `${config.signature} exists in the ABI`
        : `${config.signature} does not exist in the ABI`);
    case "abi-function-mutability": {
      const { expected } = assertion.config;
      if (!fn) {
        return makeContractAssertionResult(assertion, false, undefined,
          `${config.signature} does not exist in the ABI`);
      }
      const actual = fn.stateMutability ?? "nonpayable";
      const passed = actual === expected;
      return makeContractAssertionResult(assertion, passed, actual, passed
        ? `${config.signature} is ${expected}`
        : `Expected ${config.signature} to be ${expected}, it is ${actual}`);
    }
    case "abi-function-selector": {
      const { selector } = assertion.config;
      if (!fn) {
        return makeContractAssertionResult(assertion, false, undefined,
          `${config.signature} does not exist in the ABI`);
      }
      const actual = toFunctionSelector(fn);
      const passed = actual.toLowerCase() === selector.toLowerCase();
      return makeContractAssertionResult(assertion, passed, actual, passed
        ? `${config.signature} has selector ${actual}`
        : `Expected selector ${selector}, computed ${actual} — the signature does not match the ABI`);
    }
    default:
      return makeContractAssertionResult(assertion, false, undefined,
        `Assertion kind ${assertion.kind} has no ABI-shape evaluator`);
  }
}

const RETURN_KINDS = new Set([
  "return-equals", "return-in", "return-type",
  "return-numeric-gt", "return-numeric-gte", "return-numeric-lt", "return-numeric-lte",
  "return-numeric-between",
]);
const REVERT_KINDS = new Set([
  "reverts", "does-not-revert", "revert-error-name", "revert-error-args", "revert-reason-contains",
]);
const EVENT_KINDS = new Set([
  "event-emitted", "event-absent", "event-count", "event-arg-equals", "event-sequence",
]);
const STATE_DELTA_KINDS = new Set(["state-delta-direction", "state-delta-equals"]);
const GAS_KINDS = new Set(["gas-under"]);
const RECEIPT_KINDS = new Set(["receipt-status", "receipt-confirmations-min", "receipt-log-count"]);
const ABI_SHAPE_KINDS = new Set(["abi-function-exists", "abi-function-mutability", "abi-function-selector"]);

/** Evaluate one contract assertion against the outcome of the tested call. */
export function evaluateContractAssertion(
  assertion: ContractAssertion,
  outcome: ContractCallOutcome,
  context: ContractAssertionContext
): AssertionResult {
  try {
    if (RETURN_KINDS.has(assertion.kind)) return evaluateReturnAssertion(assertion, outcome);
    if (REVERT_KINDS.has(assertion.kind)) return evaluateRevertAssertion(assertion, outcome);
    if (EVENT_KINDS.has(assertion.kind)) return evaluateEventAssertion(assertion, outcome);
    if (STATE_DELTA_KINDS.has(assertion.kind)) return evaluateStateDeltaAssertion(assertion, context);
    if (GAS_KINDS.has(assertion.kind)) return evaluateGasAssertion(assertion, outcome);
    if (RECEIPT_KINDS.has(assertion.kind)) return evaluateReceiptAssertion(assertion, outcome);
    if (ABI_SHAPE_KINDS.has(assertion.kind)) return evaluateAbiShapeAssertion(assertion, context);
    return makeContractAssertionResult(assertion, false, undefined,
      `Assertion kind ${(assertion as ContractAssertion).kind} has no evaluator`);
  } catch (error) {
    return makeContractAssertionResult(assertion, false, undefined,
      `Assertion could not be evaluated safely: ${error instanceof Error ? error.message : "unknown error"}`);
  }
}

export function evaluateContractAssertions(
  assertions: readonly ContractAssertion[],
  outcome: ContractCallOutcome,
  context: ContractAssertionContext
): AssertionResult[] {
  return assertions
    .filter((assertion) => assertion.enabled)
    .map((assertion) => evaluateContractAssertion(assertion, outcome, context));
}
