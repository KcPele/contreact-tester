import type {
  ApiTestRun,
  AssertionResult,
  TestCaseRunResult,
} from "./types";

export function assertionResult(
  id: string,
  passed: boolean,
  actual: unknown = passed ? 200 : 500
): AssertionResult {
  return {
    assertionId: id,
    label: id,
    kind: "status-equals",
    passed,
    expected: 200,
    actual,
    message: passed ? "passed" : "failed",
  };
}

export function caseResult(
  testCaseId: string,
  status: TestCaseRunResult["status"],
  options: {
    durationMs?: number;
    endpointId?: string;
    responseStatus?: number;
    responseBody?: unknown;
    assertions?: AssertionResult[];
  } = {}
): TestCaseRunResult {
  return {
    id: `result-${testCaseId}`,
    testCaseId,
    endpointId: options.endpointId ?? `endpoint-${testCaseId}`,
    testCaseName: `Case ${testCaseId}`,
    status,
    startedAt: "2026-07-22T00:00:00.000Z",
    completedAt: "2026-07-22T00:00:01.000Z",
    durationMs: options.durationMs ?? 10,
    ...(options.responseStatus === undefined
      ? {}
      : {
          response: {
            status: options.responseStatus,
            headers: {},
            body: options.responseBody ?? {},
            durationMs: options.durationMs ?? 10,
          },
        }),
    assertionResults:
      options.assertions ??
      (status === "skipped" || status === "error"
        ? []
        : [assertionResult(`assertion-${testCaseId}`, status === "passed")]),
  };
}

export function testRun(
  id: string,
  results: TestCaseRunResult[],
  startedAt = "2026-07-22T00:00:00.000Z"
): ApiTestRun {
  const passed = results.filter((result) => result.status === "passed").length;
  const failed = results.filter((result) => result.status === "failed").length;
  const errors = results.filter((result) => result.status === "error").length;
  const skipped = results.filter((result) => result.status === "skipped").length;
  return {
    id,
    backendId: "backend",
    name: id,
    trigger: "ci",
    status: failed + errors > 0 ? "failed" : "passed",
    startedAt,
    completedAt: startedAt,
    durationMs: results.reduce((total, result) => total + result.durationMs, 0),
    total: results.length,
    passed,
    failed,
    errors,
    skipped,
    results,
  };
}
