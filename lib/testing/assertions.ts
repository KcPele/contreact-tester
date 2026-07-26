import { normalizeAssertion } from "./assertion-normalization";
import { evaluateBodyAssertion } from "./assertion-body";
import { evaluateHttpAssertion } from "./assertion-http";
import { invalidAssertionResult, makeAssertionResult } from "./assertion-result";
import { evaluateSchemaAssertion } from "./assertion-schema";
import {
  evaluateTemporalAssertion,
  type AssertionEvaluationContext,
} from "./assertion-temporal";
import type { AnyApiAssertion, AssertionResult, TestResponseRecord } from "./types";

export type { AssertionEvaluationContext } from "./assertion-temporal";

export function evaluateAssertion(
  assertion: AnyApiAssertion,
  response: TestResponseRecord,
  context: AssertionEvaluationContext = {}
): AssertionResult {
  const normalized = normalizeAssertion(assertion);
  if (!normalized.ok) {
    const detail = normalized.errors.map((error) => `${error.path}: ${error.message}`).join("; ");
    if (normalized.errors.some((error) => error.path === "config.path")) {
      return invalidAssertionResult(assertion, `Body path could not be resolved safely: ${detail}`);
    }
    return invalidAssertionResult(assertion, `Assertion could not be evaluated: ${detail}`);
  }
  const value = normalized.assertion;
  try {
    return evaluateHttpAssertion(value, response) ??
      evaluateBodyAssertion(value, response) ??
      evaluateTemporalAssertion(value, response, context) ??
      evaluateSchemaAssertion(value, response) ??
      makeAssertionResult(value, false, undefined, `Assertion kind ${value.kind} has no evaluator`);
  } catch (error) {
    return makeAssertionResult(value, false, undefined,
      `Assertion could not be evaluated safely: ${error instanceof Error ? error.message : "unknown error"}`);
  }
}

export function evaluateAssertions(
  assertions: readonly AnyApiAssertion[],
  response: TestResponseRecord,
  context: AssertionEvaluationContext = {}
): AssertionResult[] {
  return assertions.filter((assertion) => assertion.enabled)
    .map((assertion) => evaluateAssertion(assertion, response, context));
}
