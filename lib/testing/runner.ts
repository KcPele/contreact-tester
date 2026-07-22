import { evaluateAssertions } from "./assertions";
import {
  redactAndBoundAssertions,
  redactAndBoundError,
  redactAndBoundLabel,
  redactAndBoundRequest,
  redactAndBoundResponse,
  type EvidenceOptions,
} from "./evidence";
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

export type RequestExecutionContext = {
  signal: AbortSignal;
};

export type RequestExecutor = (
  input: TestExecutionInput,
  context: RequestExecutionContext
) => Promise<RequestExecutionResult>;

export type RunnerOptions = {
  timeoutMs?: number;
  signal?: AbortSignal;
  evidence?: EvidenceOptions;
};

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

export class TestTimeoutError extends Error {
  readonly code = "timeout" as const;

  constructor(readonly timeoutMs: number) {
    super(`Request timed out after ${timeoutMs} ms`);
    this.name = "TestTimeoutError";
  }
}

export class TestCanceledError extends Error {
  readonly code = "canceled" as const;

  constructor() {
    super("Request was canceled");
    this.name = "TestCanceledError";
  }
}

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

function errorCode(
  error: unknown
): "transport" | "timeout" | "canceled" {
  if (error instanceof TestTimeoutError) return "timeout";
  if (error instanceof TestCanceledError) return "canceled";
  return "transport";
}

async function executeWithControls(
  executeRequest: RequestExecutor,
  input: TestExecutionInput,
  options: RunnerOptions
): Promise<RequestExecutionResult> {
  if (options.signal?.aborted) throw new TestCanceledError();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;

  const interrupted = new Promise<never>((_resolve, reject) => {
    if (options.signal) {
      cancel = () => {
        const error = new TestCanceledError();
        controller.abort(error);
        reject(error);
      };
      options.signal.addEventListener("abort", cancel, { once: true });
    }
    if (options.timeoutMs !== undefined) {
      timer = setTimeout(() => {
        const error = new TestTimeoutError(options.timeoutMs as number);
        controller.abort(error);
        reject(error);
      }, options.timeoutMs);
    }
  });

  try {
    return await Promise.race([
      executeRequest(input, { signal: controller.signal }),
      interrupted,
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (cancel && options.signal) {
      options.signal.removeEventListener("abort", cancel);
    }
  }
}

function skippedResult(
  testCase: ApiTestCase,
  dependencies: RunnerDependencies,
  reason: string,
  options: RunnerOptions
): TestCaseRunResult {
  const timestamp = dependencies.now().toISOString();
  const name = redactAndBoundLabel(testCase.name, options.evidence);
  const error = redactAndBoundError(reason, options.evidence);
  return snapshot({
    id: dependencies.createId(),
    testCaseId: testCase.id,
    endpointId: testCase.endpointId,
    testCaseName: name.value,
    ...(name.truncation ? { testCaseNameTruncation: name.truncation } : {}),
    status: "skipped",
    startedAt: timestamp,
    completedAt: timestamp,
    durationMs: 0,
    assertionResults: [],
    error: error.value,
    ...(error.truncation ? { errorTruncation: error.truncation } : {}),
  });
}

function configurationErrorResult(
  testCase: ApiTestCase,
  endpointId: string,
  dependencies: RunnerDependencies,
  message: string,
  options: RunnerOptions
): TestCaseRunResult {
  const timestamp = dependencies.now().toISOString();
  const name = redactAndBoundLabel(testCase.name, options.evidence);
  const error = redactAndBoundError(message, options.evidence);
  return snapshot({
    id: dependencies.createId(),
    testCaseId: testCase.id,
    endpointId,
    testCaseName: name.value,
    ...(name.truncation ? { testCaseNameTruncation: name.truncation } : {}),
    status: "error",
    startedAt: timestamp,
    completedAt: timestamp,
    durationMs: 0,
    assertionResults: [],
    error: error.value,
    ...(error.truncation ? { errorTruncation: error.truncation } : {}),
    errorCode: "configuration",
  });
}

export async function runTestCase(
  input: TestExecutionInput,
  executeRequest: RequestExecutor,
  dependencies: RunnerDependencies = defaultDependencies,
  options: RunnerOptions = {}
): Promise<TestCaseRunResult> {
  const executionInput = snapshot(input);
  if (!executionInput.testCase.enabled) {
    return skippedResult(
      executionInput.testCase,
      dependencies,
      "Test case is disabled",
      options
    );
  }
  if (!executionInput.testCase.assertions.some((assertion) => assertion.enabled)) {
    return configurationErrorResult(
      executionInput.testCase,
      executionInput.endpointId,
      dependencies,
      "Test case has no enabled assertions",
      options
    );
  }
  if (
    options.timeoutMs !== undefined &&
    (!Number.isFinite(options.timeoutMs) || options.timeoutMs < 0)
  ) {
    return configurationErrorResult(
      executionInput.testCase,
      executionInput.endpointId,
      dependencies,
      "Timeout must be a non-negative finite number",
      options
    );
  }

  const id = dependencies.createId();
  const started = dependencies.now();
  const storedName = redactAndBoundLabel(
    executionInput.testCase.name,
    options.evidence
  );
  try {
    const { request, response } = await executeWithControls(
      executeRequest,
      executionInput,
      options
    );
    const assertionResults = evaluateAssertions(
      executionInput.testCase.assertions,
      response
    );
    const storedRequest = redactAndBoundRequest(request, options.evidence);
    const storedResponse = redactAndBoundResponse(response, options.evidence);
    const storedAssertions = redactAndBoundAssertions(
      assertionResults,
      options.evidence
    );
    const completed = dependencies.now();
    const status = assertionResults.every((assertion) => assertion.passed)
      ? "passed"
      : "failed";

    return snapshot({
      id,
      testCaseId: executionInput.testCase.id,
      endpointId: executionInput.endpointId,
      testCaseName: storedName.value,
      ...(storedName.truncation
        ? { testCaseNameTruncation: storedName.truncation }
        : {}),
      status,
      startedAt: started.toISOString(),
      completedAt: completed.toISOString(),
      durationMs: response.durationMs,
      request: storedRequest,
      response: storedResponse,
      assertionResults: storedAssertions,
    });
  } catch (error) {
    const completed = dependencies.now();
    const storedError = redactAndBoundError(
      errorMessage(error),
      options.evidence
    );
    return snapshot({
      id,
      testCaseId: executionInput.testCase.id,
      endpointId: executionInput.endpointId,
      testCaseName: storedName.value,
      ...(storedName.truncation
        ? { testCaseNameTruncation: storedName.truncation }
        : {}),
      status: "error",
      startedAt: started.toISOString(),
      completedAt: completed.toISOString(),
      durationMs: Math.max(0, completed.getTime() - started.getTime()),
      assertionResults: [],
      error: storedError.value,
      errorCode: errorCode(error),
      ...(storedError.truncation
        ? { errorTruncation: storedError.truncation }
        : {}),
    });
  }
}

export async function runTestBatch(
  input: RunTestBatchInput,
  executeRequest: RequestExecutor,
  dependencies: RunnerDependencies = defaultDependencies,
  options: RunnerOptions = {}
): Promise<ApiTestRun> {
  const batchInput = snapshot(input);
  const id = dependencies.createId();
  const started = dependencies.now();
  const results: TestCaseRunResult[] = [];
  let stopped = false;
  let canceled = options.signal?.aborted ?? false;

  for (const testCase of batchInput.testCases) {
    if (stopped || canceled) {
      results.push(
        skippedResult(
          testCase,
          dependencies,
          canceled
            ? "Skipped because the run was canceled"
            : "Skipped after an earlier failure",
          options
        )
      );
      continue;
    }

    const result = await runTestCase(
      { testCase, endpointId: testCase.endpointId },
      executeRequest,
      dependencies,
      options
    );
    results.push(result);
    canceled = result.errorCode === "canceled";
    stopped =
      batchInput.stopOnFailure &&
      (result.status === "failed" || result.status === "error");
  }

  const completed = dependencies.now();
  const storedName = redactAndBoundLabel(batchInput.name, options.evidence);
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
    name: storedName.value,
    ...(storedName.truncation ? { nameTruncation: storedName.truncation } : {}),
    trigger: batchInput.trigger,
    status: canceled
      ? "canceled"
      : counts.failed > 0 || counts.errors > 0
        ? "failed"
        : "passed",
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
