import { evaluateAssertions } from "./assertions";
import type {
  ApiTestCase,
  ApiTestRun,
  TestCaseRunResult,
  TestExecutionInput,
  TestRequestRecord,
  TestResponseRecord,
} from "./types";

export type RequestExecutionResult = {
  request: TestRequestRecord;
  response: TestResponseRecord;
};

export type RequestExecutor = (
  input: TestExecutionInput
) => Promise<RequestExecutionResult>;

export type RunnerDependencies = {
  createId: () => string;
  now: () => Date;
};

export type RunTestBatchInput = {
  backendId: string;
  name: string;
  trigger: ApiTestRun["trigger"];
  testCases: readonly ApiTestCase[];
  stopOnFailure: boolean;
  suiteId?: string;
};

const defaultDependencies: RunnerDependencies = {
  createId: () => crypto.randomUUID(),
  now: () => new Date(),
};

function deepFreeze<T>(value: T): T {
  if ((typeof value !== "object" && typeof value !== "function") || value === null) {
    return value;
  }
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

function snapshot<T>(value: T): T {
  return deepFreeze(structuredClone(value));
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Request execution failed";
}

function skippedResult(
  testCase: ApiTestCase,
  dependencies: RunnerDependencies,
  reason: string
): TestCaseRunResult {
  const timestamp = dependencies.now().toISOString();
  return snapshot({
    id: dependencies.createId(),
    testCaseId: testCase.id,
    endpointId: testCase.endpointId,
    testCaseName: testCase.name,
    status: "skipped",
    startedAt: timestamp,
    completedAt: timestamp,
    durationMs: 0,
    assertionResults: [],
    error: reason,
  });
}

function configurationErrorResult(
  testCase: ApiTestCase,
  endpointId: string,
  dependencies: RunnerDependencies,
  message: string
): TestCaseRunResult {
  const timestamp = dependencies.now().toISOString();
  return snapshot({
    id: dependencies.createId(),
    testCaseId: testCase.id,
    endpointId,
    testCaseName: testCase.name,
    status: "error",
    startedAt: timestamp,
    completedAt: timestamp,
    durationMs: 0,
    assertionResults: [],
    error: message,
  });
}

export async function runTestCase(
  input: TestExecutionInput,
  executeRequest: RequestExecutor,
  dependencies: RunnerDependencies = defaultDependencies
): Promise<TestCaseRunResult> {
  const executionInput = snapshot(input);
  if (!executionInput.testCase.enabled) {
    return skippedResult(executionInput.testCase, dependencies, "Test case is disabled");
  }
  if (!executionInput.testCase.assertions.some((assertion) => assertion.enabled)) {
    return configurationErrorResult(
      executionInput.testCase,
      executionInput.endpointId,
      dependencies,
      "Test case has no enabled assertions"
    );
  }

  const id = dependencies.createId();
  const started = dependencies.now();
  try {
    const { request, response } = await executeRequest(executionInput);
    const assertionResults = evaluateAssertions(
      executionInput.testCase.assertions,
      response
    );
    const completed = dependencies.now();
    const status = assertionResults.every((assertion) => assertion.passed)
      ? "passed"
      : "failed";

    return snapshot({
      id,
      testCaseId: executionInput.testCase.id,
      endpointId: executionInput.endpointId,
      testCaseName: executionInput.testCase.name,
      status,
      startedAt: started.toISOString(),
      completedAt: completed.toISOString(),
      durationMs: response.durationMs,
      request,
      response,
      assertionResults,
    });
  } catch (error) {
    const completed = dependencies.now();
    return snapshot({
      id,
      testCaseId: executionInput.testCase.id,
      endpointId: executionInput.endpointId,
      testCaseName: executionInput.testCase.name,
      status: "error",
      startedAt: started.toISOString(),
      completedAt: completed.toISOString(),
      durationMs: Math.max(0, completed.getTime() - started.getTime()),
      assertionResults: [],
      error: errorMessage(error),
    });
  }
}

export async function runTestBatch(
  input: RunTestBatchInput,
  executeRequest: RequestExecutor,
  dependencies: RunnerDependencies = defaultDependencies
): Promise<ApiTestRun> {
  const batchInput = snapshot(input);
  const id = dependencies.createId();
  const started = dependencies.now();
  const results: TestCaseRunResult[] = [];
  let stopped = false;

  for (const testCase of batchInput.testCases) {
    if (stopped) {
      results.push(skippedResult(testCase, dependencies, "Skipped after an earlier failure"));
      continue;
    }

    const result = await runTestCase(
      { testCase, endpointId: testCase.endpointId },
      executeRequest,
      dependencies
    );
    results.push(result);
    stopped =
      batchInput.stopOnFailure &&
      (result.status === "failed" || result.status === "error");
  }

  const completed = dependencies.now();
  const counts = results.reduce(
    (summary, result) => {
      if (result.status === "passed") summary.passed += 1;
      if (result.status === "failed") summary.failed += 1;
      if (result.status === "error") summary.errors += 1;
      if (result.status === "skipped") summary.skipped += 1;
      summary.durationMs += result.durationMs;
      return summary;
    },
    { passed: 0, failed: 0, errors: 0, skipped: 0, durationMs: 0 }
  );

  return snapshot({
    id,
    suiteId: batchInput.suiteId,
    backendId: batchInput.backendId,
    name: batchInput.name,
    trigger: batchInput.trigger,
    status: counts.failed > 0 || counts.errors > 0 ? "failed" : "passed",
    startedAt: started.toISOString(),
    completedAt: completed.toISOString(),
    durationMs: counts.durationMs,
    total: results.length,
    passed: counts.passed,
    failed: counts.failed,
    errors: counts.errors,
    skipped: counts.skipped,
    results,
  });
}
