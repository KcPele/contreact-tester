import { resolveBodyPath } from "./body-path";
import { parseAssertionTimestamp } from "./assertion-date";
import { makeAssertionResult } from "./assertion-result";
import type { AssertionResult, DeclarativeApiAssertion, TestResponseRecord } from "./types";

export type AssertionEvaluationContext = { now?: () => number };

export function evaluateTemporalAssertion(
  assertion: DeclarativeApiAssertion,
  response: TestResponseRecord,
  context: AssertionEvaluationContext
): AssertionResult | undefined {
  if (!assertion.kind.startsWith("date-")) return undefined;
  const config = assertion.config as Record<string, unknown>;
  const path = config.path as string;
  const resolved = resolveBodyPath(response.body, path);
  if (!resolved.found) return makeAssertionResult(assertion, false, undefined,
    resolved.unsafe ? `Body path ${path} could not be resolved safely` : `Body path ${path} does not exist`);
  const actual = parseAssertionTimestamp(resolved.value);
  if (actual === undefined) return makeAssertionResult(assertion, false, resolved.value, "Body path is not a valid ISO timestamp or finite epoch millisecond value");
  if (assertion.kind === "date-valid") return makeAssertionResult(assertion, true, actual, "Body path contains a valid timestamp", "valid timestamp");
  if (assertion.kind === "date-before" || assertion.kind === "date-after") {
    const expected = parseAssertionTimestamp(config.value);
    if (expected === undefined) return makeAssertionResult(assertion, false, actual, "Configured timestamp is invalid", config.value);
    const passed = assertion.kind === "date-before" ? actual < expected : actual > expected;
    return makeAssertionResult(assertion, passed, actual, passed ? "Timestamp comparison passed" : "Timestamp comparison failed", expected);
  }
  if (assertion.kind === "date-within-window") {
    const start = parseAssertionTimestamp(config.start);
    const end = parseAssertionTimestamp(config.end);
    if (start === undefined || end === undefined || start > end) {
      return makeAssertionResult(assertion, false, actual, "Configured timestamp window is invalid", config);
    }
    const passed = actual >= start && actual <= end;
    return makeAssertionResult(assertion, passed, actual, passed ? "Timestamp is within the inclusive window" : "Timestamp is outside the inclusive window", { start, end });
  }
  const now = context.now?.();
  if (now === undefined || !Number.isFinite(now)) {
    return makeAssertionResult(assertion, false, actual, "A deterministic current time is required for freshness assertions", config);
  }
  const age = now - actual;
  const passed = age <= (config.maxAgeMs as number) && age >= -((config.allowFutureMs as number | undefined) ?? 0);
  return makeAssertionResult(assertion, passed, age, passed ? "Timestamp is fresh" : "Timestamp is outside the allowed freshness window", config);
}
