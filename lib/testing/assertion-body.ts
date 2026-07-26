import { resolveBodyPath } from "./body-path";
import { compileSafeRegex, MAX_REGEX_INPUT_LENGTH } from "./assertion-safety";
import { makeAssertionResult } from "./assertion-result";
import {
  containsValue, deepEqual, expectedSize, isRecord, jsonKey, isSubset,
  matchesSize, valueType,
} from "./assertion-values";
import type { AssertionResult, DeclarativeApiAssertion, TestResponseRecord } from "./types";

function pathFailure(
  assertion: DeclarativeApiAssertion, unsafe: boolean, path: string
): AssertionResult {
  return makeAssertionResult(assertion, false, undefined, unsafe
    ? `Body path ${path} could not be resolved safely`
    : `Body path ${path} does not exist`);
}

function numericResult(
  assertion: DeclarativeApiAssertion, value: unknown, predicate: (number: number) => boolean
): AssertionResult {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return makeAssertionResult(assertion, false, value, "Body path is not a finite number");
  }
  const passed = predicate(value);
  return makeAssertionResult(assertion, passed, value, passed
    ? "Numeric assertion passed" : "Numeric assertion failed");
}

export function evaluateBodyAssertion(
  assertion: DeclarativeApiAssertion,
  response: TestResponseRecord
): AssertionResult | undefined {
  const config = assertion.config as Record<string, unknown>;
  if (!("path" in config)) return undefined;
  const path = config.path as string;
  const resolved = resolveBodyPath(response.body, path);
  if (assertion.kind === "body-path-missing") {
    const unsafe = !resolved.found && resolved.unsafe;
    const passed = !resolved.found && !unsafe;
    return makeAssertionResult(assertion, passed, resolved.found ? resolved.value : undefined,
      unsafe ? `Body path ${path} could not be resolved safely` : passed ? `Body path ${path} is absent` : `Body path ${path} exists`, path);
  }
  if (!resolved.found) return pathFailure(assertion, resolved.unsafe, path);
  const actual = resolved.value;
  switch (assertion.kind) {
    case "body-path-exists": return makeAssertionResult(assertion, true, actual, `Body path ${path} exists`, path);
    case "body-path-equals":
    case "body-path-not-equals": {
      const equal = deepEqual(actual, config.value);
      const passed = assertion.kind === "body-path-equals" ? equal : !equal;
      return makeAssertionResult(assertion, passed, actual, passed
        ? `Body path ${path} ${equal ? "matches" : "differs as expected"}`
        : `Body path ${path} ${equal ? "unexpectedly matches" : "did not match"}`, config.value);
    }
    case "body-path-contains": {
      const passed = containsValue(actual, config.value);
      return makeAssertionResult(assertion, passed, actual, passed ? `Body path ${path} contains the expected value` : `Body path ${path} does not contain the expected value`, config.value);
    }
    case "body-path-type": {
      const expected = config.valueType as string;
      const actualType = valueType(actual);
      const passed = expected === "number"
        ? typeof actual === "number" && Number.isFinite(actual)
        : expected === "object" ? isRecord(actual) : actualType === expected;
      return makeAssertionResult(assertion, passed, actualType, passed ? `Body path ${path} has type ${expected}` : `Body path ${path} has type ${actualType}, expected ${expected}`, expected);
    }
    case "string-prefix":
    case "string-suffix": {
      if (typeof actual !== "string") return makeAssertionResult(assertion, false, actual, "Body path is not a string", config.value);
      const normalize = (value: string) => config.caseSensitive === false ? value.toLocaleLowerCase("en-US") : value;
      const source = normalize(actual);
      const expected = normalize(config.value as string);
      const passed = assertion.kind === "string-prefix" ? source.startsWith(expected) : source.endsWith(expected);
      return makeAssertionResult(assertion, passed, actual, passed ? "String boundary assertion passed" : "String boundary assertion failed", config.value);
    }
    case "string-regex": {
      if (typeof actual !== "string") return makeAssertionResult(assertion, false, actual, "Body path is not a string", config.pattern);
      if (actual.length > MAX_REGEX_INPUT_LENGTH) return makeAssertionResult(assertion, false, "[Input omitted]", "String exceeds the safe regex input limit", config.pattern);
      const regex = compileSafeRegex(config.pattern as string, (config.flags as string | undefined) ?? "");
      const passed = regex?.test(actual) === true;
      return makeAssertionResult(assertion, passed, actual, passed ? "String matches the pattern" : "String does not match the pattern", config.pattern);
    }
    case "string-length": {
      if (typeof actual !== "string") return makeAssertionResult(assertion, false, actual, "Body path is not a string");
      const length = Array.from(actual).length;
      const passed = matchesSize(length, config.min as number | undefined, config.max as number | undefined);
      return makeAssertionResult(assertion, passed, length, passed ? `String length is ${length}` : `String length is ${length}; expected ${expectedSize(config.min as number | undefined, config.max as number | undefined)}`, config);
    }
    case "numeric-gt": return numericResult(assertion, actual, (value) => value > (config.value as number));
    case "numeric-gte": return numericResult(assertion, actual, (value) => value >= (config.value as number));
    case "numeric-lt": return numericResult(assertion, actual, (value) => value < (config.value as number));
    case "numeric-lte": return numericResult(assertion, actual, (value) => value <= (config.value as number));
    case "numeric-between": return numericResult(assertion, actual, (value) =>
      (config.inclusiveMin === false ? value > (config.min as number) : value >= (config.min as number)) &&
      (config.inclusiveMax === false ? value < (config.max as number) : value <= (config.max as number)));
    case "numeric-approx": return numericResult(assertion, actual, (value) =>
      Math.abs(value - (config.value as number)) <= (config.tolerance as number));
    case "array-length": {
      if (!Array.isArray(actual)) return makeAssertionResult(assertion, false, actual, "Body path is not an array");
      const passed = matchesSize(actual.length, config.min as number | undefined, config.max as number | undefined);
      return makeAssertionResult(assertion, passed, actual.length, passed ? `Array length is ${actual.length}` : `Array length is ${actual.length}; expected ${expectedSize(config.min as number | undefined, config.max as number | undefined)}`, config);
    }
    case "array-contains":
    case "array-contains-all":
    case "array-set-equals":
    case "array-order-equals":
    case "array-unique": {
      if (!Array.isArray(actual)) return makeAssertionResult(assertion, false, actual, "Body path is not an array");
      if (actual.length > 10_000) return makeAssertionResult(assertion, false, actual.length,
        "Array exceeds the safe collection assertion limit of 10000 items");
      let passed = false;
      if (assertion.kind === "array-contains") passed = actual.some((item) => deepEqual(item, config.value));
      if (assertion.kind === "array-contains-all") {
        const actualKeys = actual.map(jsonKey);
        const expectedKeys = (config.values as unknown[]).map(jsonKey);
        const actualSet = new Set(actualKeys);
        passed = !actualKeys.includes(undefined) && !expectedKeys.includes(undefined) &&
          expectedKeys.every((key) => actualSet.has(key));
      }
      if (assertion.kind === "array-order-equals") passed = deepEqual(actual, config.values);
      if (assertion.kind === "array-set-equals") {
        const actualKeys = actual.map(jsonKey);
        const expectedKeys = (config.values as unknown[]).map(jsonKey);
        const actualSet = new Set(actualKeys);
        const expectedSet = new Set(expectedKeys);
        passed = !actualKeys.includes(undefined) && !expectedKeys.includes(undefined) &&
          actualSet.size === expectedSet.size &&
          [...actualSet].every((key) => expectedSet.has(key));
      }
      if (assertion.kind === "array-unique") {
        const keys = actual.map(jsonKey);
        passed = !keys.includes(undefined) && new Set(keys).size === keys.length;
      }
      return makeAssertionResult(assertion, passed, actual, passed ? "Array assertion passed" : "Array assertion failed", config.values ?? config.value ?? config);
    }
    case "object-size": {
      if (!isRecord(actual)) return makeAssertionResult(assertion, false, actual, "Body path is not an object");
      const size = Object.keys(actual).length;
      const passed = matchesSize(size, config.min as number | undefined, config.max as number | undefined);
      return makeAssertionResult(assertion, passed, size, passed ? `Object size is ${size}` : `Object size is ${size}; expected ${expectedSize(config.min as number | undefined, config.max as number | undefined)}`, config);
    }
    case "object-contains": {
      const passed = isSubset(actual, config.value);
      return makeAssertionResult(assertion, passed, actual, passed ? "Object contains the expected subset" : "Object does not contain the expected subset", config.value);
    }
    default: return undefined;
  }
}
