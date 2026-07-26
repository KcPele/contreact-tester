import type { AssertionResult, DeclarativeApiAssertion } from "./types";
import { isSupportedAssertionKind } from "./assertion-normalization";
import { jsonSafeEvidence } from "./assertion-values";

export function makeAssertionResult(
  assertion: DeclarativeApiAssertion,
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
    expected: jsonSafeEvidence(expected),
    actual: actual === undefined ? undefined : jsonSafeEvidence(actual),
    message,
  };
}

export function invalidAssertionResult(
  raw: unknown,
  message: string
): AssertionResult {
  const value = typeof raw === "object" && raw !== null
    ? raw as Record<string, unknown>
    : {};
  return {
    assertionId: typeof value.id === "string" ? value.id : "invalid-assertion",
    label: typeof value.label === "string" ? value.label : "Invalid assertion",
    kind: isSupportedAssertionKind(value.kind) ? value.kind : "body-schema",
    passed: false,
    message,
  };
}
