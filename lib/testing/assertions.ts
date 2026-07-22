import type {
  ApiAssertion,
  AssertionResult,
  TestResponseRecord,
} from "./types";
import { z } from "zod";

type PathResolution =
  | { found: true; value: unknown }
  | { found: false; unsafe: boolean };

const forbiddenPathSegments = new Set(["__proto__", "prototype", "constructor"]);
const bodyTypes = new Set([
  "array",
  "boolean",
  "integer",
  "null",
  "number",
  "object",
  "string",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePath(path: string): string[] | undefined {
  const normalized = path === "$" ? "" : path.replace(/^\$\.?/, "");
  if (normalized === "") return [];

  const segments: string[] = [];
  let cursor = 0;
  const token = /(?:^|\.)([^.[\]]+)|\[(\d+)\]/gy;
  while (cursor < normalized.length) {
    token.lastIndex = cursor;
    const match = token.exec(normalized);
    if (!match || match.index !== cursor) return undefined;
    segments.push(match[1] ?? match[2]);
    cursor = token.lastIndex;
  }
  return segments;
}

function resolveBodyPath(body: unknown, path: string | undefined): PathResolution {
  if (typeof path !== "string") return { found: false, unsafe: true };
  const segments = parsePath(path);
  if (!segments || segments.some((segment) => forbiddenPathSegments.has(segment))) {
    return { found: false, unsafe: true };
  }

  let value = body;
  try {
    for (const segment of segments) {
      if ((typeof value !== "object" && typeof value !== "function") || value === null) {
        return { found: false, unsafe: false };
      }
      if (!Object.prototype.hasOwnProperty.call(value, segment)) {
        return { found: false, unsafe: false };
      }
      value = (value as Record<string, unknown>)[segment];
    }
  } catch {
    return { found: false, unsafe: true };
  }
  return { found: true, value };
}

function deepEqual(actual: unknown, expected: unknown): boolean {
  if (Object.is(actual, expected)) return true;
  if (Array.isArray(actual) || Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      Array.isArray(expected) &&
      actual.length === expected.length &&
      actual.every((value, index) => deepEqual(value, expected[index]))
    );
  }
  if (!isRecord(actual) || !isRecord(expected)) return false;
  const actualKeys = Object.keys(actual);
  const expectedKeys = Object.keys(expected);
  return (
    actualKeys.length === expectedKeys.length &&
    actualKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(expected, key) &&
        deepEqual(actual[key], expected[key])
    )
  );
}

function valueType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number" && Number.isInteger(value)) return "integer";
  return typeof value;
}

function matchesType(value: unknown, expected: string): boolean {
  if (expected === "integer") return typeof value === "number" && Number.isInteger(value);
  if (expected === "number") return typeof value === "number" && Number.isFinite(value);
  if (expected === "object") return isRecord(value);
  return valueType(value) === expected;
}

function schemaFailure(value: unknown, schema: unknown): string | undefined {
  const converted = z.fromJSONSchema(
    schema as Parameters<typeof z.fromJSONSchema>[0]
  );
  const validation = converted.safeParse(value);
  if (validation.success) return undefined;

  const issue = validation.error.issues[0];
  const path = issue.path.reduce<string>(
    (current, segment) =>
      typeof segment === "number"
        ? `${current}[${segment}]`
        : `${current}.${String(segment)}`,
    "$"
  );
  return `${path}: ${issue.message}`;
}

function headerValue(
  headers: Record<string, string>,
  name: string | undefined
): { found: boolean; value?: string } {
  if (typeof name !== "string" || name.length === 0) return { found: false };
  const target = name.toLocaleLowerCase("en-US");
  const key = Object.keys(headers).find(
    (candidate) => candidate.toLocaleLowerCase("en-US") === target
  );
  return key === undefined ? { found: false } : { found: true, value: headers[key] };
}

function result(
  assertion: ApiAssertion,
  passed: boolean,
  actual: unknown,
  message: string
): AssertionResult {
  return {
    assertionId: assertion.id,
    label: assertion.label,
    kind: assertion.kind,
    passed,
    expected: assertion.expected,
    actual,
    message,
  };
}

export function evaluateAssertion(
  assertion: ApiAssertion,
  response: TestResponseRecord
): AssertionResult {
  try {
    switch (assertion.kind) {
      case "status-equals": {
        const valid = typeof assertion.expected === "number" && Number.isInteger(assertion.expected);
        return result(
          assertion,
          valid && response.status === assertion.expected,
          response.status,
          valid && response.status === assertion.expected
            ? `Status is ${response.status}`
            : valid
              ? `Expected status ${assertion.expected}, received ${response.status}`
              : "Expected status must be an integer"
        );
      }
      case "status-in": {
        const expected = assertion.expected;
        const valid =
          Array.isArray(expected) &&
          expected.length > 0 &&
          expected.every((status) => typeof status === "number" && Number.isInteger(status));
        const passed = valid && expected.includes(response.status);
        return result(
          assertion,
          passed,
          response.status,
          passed
            ? `Status ${response.status} is allowed`
            : valid
              ? `Status ${response.status} is not allowed`
              : "Allowed statuses must be a non-empty integer array"
        );
      }
      case "response-time-under": {
        const expected = assertion.expected;
        const valid =
          typeof expected === "number" &&
          Number.isFinite(expected) &&
          expected >= 0;
        const passed = valid && response.durationMs < expected;
        return result(
          assertion,
          passed,
          response.durationMs,
          passed
            ? `Response completed in ${response.durationMs} ms`
            : valid
              ? `Response took ${response.durationMs} ms; expected under ${assertion.expected} ms`
              : "Maximum response time must be a non-negative finite number"
        );
      }
      case "header-exists":
      case "header-equals": {
        const header = headerValue(response.headers, assertion.path);
        const equals =
          assertion.kind === "header-equals" &&
          typeof assertion.expected === "string" &&
          header.value === assertion.expected;
        const passed = assertion.kind === "header-exists" ? header.found : header.found && equals;
        const message = !header.found
          ? `Header ${assertion.path ?? "(missing name)"} is not present`
          : assertion.kind === "header-exists"
            ? `Header ${assertion.path} is present`
            : typeof assertion.expected !== "string"
              ? "Expected header value must be a string"
              : equals
                ? `Header ${assertion.path} matches`
                : `Header ${assertion.path} did not match`;
        return result(assertion, passed, header.value, message);
      }
      case "body-path-exists":
      case "body-path-equals":
      case "body-path-type": {
        const resolved = resolveBodyPath(response.body, assertion.path);
        if (!resolved.found) {
          return result(
            assertion,
            false,
            undefined,
            resolved.unsafe
              ? `Body path ${assertion.path ?? "(missing path)"} could not be resolved safely`
              : `Body path ${assertion.path} does not exist`
          );
        }
        if (assertion.kind === "body-path-exists") {
          return result(assertion, true, resolved.value, `Body path ${assertion.path} exists`);
        }
        if (assertion.kind === "body-path-equals") {
          const passed = deepEqual(resolved.value, assertion.expected);
          return result(
            assertion,
            passed,
            resolved.value,
            passed ? `Body path ${assertion.path} matches` : `Body path ${assertion.path} did not match`
          );
        }
        const valid = typeof assertion.expected === "string" && bodyTypes.has(assertion.expected);
        const passed = valid && matchesType(resolved.value, assertion.expected as string);
        return result(
          assertion,
          passed,
          valueType(resolved.value),
          passed
            ? `Body path ${assertion.path} has type ${assertion.expected}`
            : valid
              ? `Body path ${assertion.path} has type ${valueType(resolved.value)}, expected ${assertion.expected}`
              : "Expected body type is not supported"
        );
      }
      case "body-schema": {
        const failure = schemaFailure(response.body, assertion.expected);
        return result(
          assertion,
          failure === undefined,
          response.body,
          failure ?? "Response body matches the schema"
        );
      }
    }
  } catch (error) {
    return result(
      assertion,
      false,
      undefined,
      `Assertion could not be evaluated: ${error instanceof Error ? error.message : "unknown error"}`
    );
  }
}

export function evaluateAssertions(
  assertions: readonly ApiAssertion[],
  response: TestResponseRecord
): AssertionResult[] {
  return assertions
    .filter((assertion) => assertion.enabled)
    .map((assertion) => evaluateAssertion(assertion, response));
}
