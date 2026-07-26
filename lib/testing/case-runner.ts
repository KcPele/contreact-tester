import { evaluateAssertions } from "./assertions";
import {
  redactAndBoundAssertions,
  redactAndBoundError,
  redactAndBoundLabel,
  redactAndBoundRequest,
  redactAndBoundResponse,
  type EvidenceOptions,
} from "./evidence";
import {
  applyResponseExtractions,
  storeExtractionResults,
  type ResponseExtraction,
  type RuntimeVariableContext,
} from "./extraction";
import {
  executeWithControls,
  TestCanceledError,
  TestTimeoutError,
  waitForRetry,
} from "./execution-control";
import {
  caseProgressEvent,
  emitProgress,
  type CaseProgressContext,
  type TestProgressCallback,
} from "./progress";
import {
  resolveRetryPolicy,
  shouldRetryError,
  shouldRetryStatus,
  type RetryPolicy,
} from "./retry";
import { immutableSnapshot } from "./snapshots";
import { RequestMaterializationError } from "./request-variants";
import type {
  ExecutableApiTestCase,
  TestAttemptRecord,
  TestCaseRunResult,
  TestExecutionInput,
  TestRequestRecord,
  TestResponseRecord,
} from "./types";

export type RequestExecutionResult = {
  request: TestRequestRecord;
  response: TestResponseRecord;
  testCase?: ExecutableApiTestCase;
  secretValues?: string[];
};

export type RequestExecutionContext = {
  signal: AbortSignal;
  variables: RuntimeVariableContext;
  iterationId?: string;
  dataRowId?: string;
  executionId?: string;
};

export type RequestExecutor = (
  input: TestExecutionInput,
  context: RequestExecutionContext
) => Promise<RequestExecutionResult>;

export type RunnerDependencies = {
  createId: () => string;
  now: () => Date;
};

export type RunnerOptions = {
  timeoutMs?: number;
  signal?: AbortSignal;
  evidence?: EvidenceOptions;
  retry?: RetryPolicy;
  extractions?: readonly ResponseExtraction[];
  variables?: RuntimeVariableContext;
  onProgress?: TestProgressCallback;
  progressContext?: CaseProgressContext;
};

export type TestCaseExecutionOutcome = {
  result: TestCaseRunResult;
  variables: RuntimeVariableContext;
};

export const defaultRunnerDependencies: RunnerDependencies = {
  createId: () => crypto.randomUUID(),
  now: () => new Date(),
};

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Request execution failed";
}

function executionErrorCode(
  error: unknown
): "transport" | "timeout" | "canceled" | "configuration" {
  if (error instanceof TestTimeoutError) return "timeout";
  if (error instanceof TestCanceledError) return "canceled";
  if (error instanceof RequestMaterializationError) return "configuration";
  return "transport";
}

function emitCase(
  input: TestExecutionInput,
  state: "queued" | "running" | "completed" | "skipped",
  dependencies: RunnerDependencies,
  options: RunnerOptions,
  details: { attempt?: number; status?: TestCaseRunResult["status"] } = {}
): void {
  if (!options.onProgress) return;
  emitProgress(
    options.onProgress,
    caseProgressEvent(
      input.testCase.id,
      state,
      dependencies.now().toISOString(),
      options.progressContext,
      details
    )
  );
}

function baseResult(
  testCase: ExecutableApiTestCase,
  endpointId: string,
  dependencies: RunnerDependencies,
  options: RunnerOptions
) {
  const name = redactAndBoundLabel(testCase.name, options.evidence);
  return {
    id: dependencies.createId(),
    testCaseId: testCase.id,
    endpointId,
    testCaseName: name.value,
    ...(name.truncation ? { testCaseNameTruncation: name.truncation } : {}),
    ...(options.progressContext?.phase
      ? { phase: options.progressContext.phase }
      : {}),
    ...(options.progressContext?.stepId ? { stepId: options.progressContext.stepId } : {}),
    ...(options.progressContext?.iterationId ? { iterationId: options.progressContext.iterationId } : {}),
    ...(options.progressContext?.dataRowId ? { dataRowId: options.progressContext.dataRowId } : {}),
  };
}

export function createSkippedTestCaseResult(
  input: TestExecutionInput,
  reason: string,
  dependencies: RunnerDependencies = defaultRunnerDependencies,
  options: RunnerOptions = {},
  alreadyQueued = false
): TestCaseRunResult {
  if (!alreadyQueued) emitCase(input, "queued", dependencies, options);
  const timestamp = dependencies.now().toISOString();
  const error = redactAndBoundError(reason, options.evidence);
  const result = immutableSnapshot({
    ...baseResult(input.testCase, input.endpointId, dependencies, options),
    status: "skipped" as const,
    startedAt: timestamp,
    completedAt: timestamp,
    durationMs: 0,
    assertionResults: [],
    attemptCount: 0,
    attempts: [],
    error: error.value,
    ...(error.truncation ? { errorTruncation: error.truncation } : {}),
  });
  emitCase(input, "skipped", dependencies, options, { status: "skipped" });
  return result;
}

function configurationError(
  input: TestExecutionInput,
  message: string,
  dependencies: RunnerDependencies,
  options: RunnerOptions,
  variables: RuntimeVariableContext
): TestCaseExecutionOutcome {
  const timestamp = dependencies.now().toISOString();
  const error = redactAndBoundError(message, options.evidence);
  const result = immutableSnapshot({
    ...baseResult(input.testCase, input.endpointId, dependencies, options),
    status: "error" as const,
    startedAt: timestamp,
    completedAt: timestamp,
    durationMs: 0,
    assertionResults: [],
    attemptCount: 0,
    attempts: [],
    error: error.value,
    errorCode: "configuration" as const,
    ...(error.truncation ? { errorTruncation: error.truncation } : {}),
  });
  emitCase(input, "completed", dependencies, options, { status: "error" });
  return { result, variables };
}

function attemptErrorRecord(
  attempt: number,
  started: Date,
  completed: Date,
  error: unknown,
  options: RunnerOptions
): TestAttemptRecord {
  const code = executionErrorCode(error);
  const stored = redactAndBoundError(errorMessage(error), options.evidence);
  return {
    attempt,
    outcome:
      code === "timeout"
        ? "timeout"
        : code === "canceled"
          ? "canceled"
          : "transport-error",
    startedAt: started.toISOString(),
    completedAt: completed.toISOString(),
    durationMs: Math.max(0, completed.getTime() - started.getTime()),
    error: stored.value,
    ...(stored.truncation ? { errorTruncation: stored.truncation } : {}),
  };
}

export async function runTestCaseWithContext(
  rawInput: TestExecutionInput,
  executeRequest: RequestExecutor,
  dependencies: RunnerDependencies = defaultRunnerDependencies,
  options: RunnerOptions = {}
): Promise<TestCaseExecutionOutcome> {
  const input = immutableSnapshot(rawInput);
  const initialVariables = immutableSnapshot(options.variables ?? {});
  emitCase(input, "queued", dependencies, options);
  if (!input.testCase.enabled) {
    return {
      result: createSkippedTestCaseResult(
        input,
        "Test case is disabled",
        dependencies,
        options,
        true
      ),
      variables: initialVariables,
    };
  }
  if (!input.testCase.assertions.some((assertion) => assertion.enabled)) {
    return configurationError(
      input,
      "Test case has no enabled assertions",
      dependencies,
      options,
      initialVariables
    );
  }
  if (
    options.timeoutMs !== undefined &&
    (!Number.isFinite(options.timeoutMs) || options.timeoutMs < 0)
  ) {
    return configurationError(
      input,
      "Timeout must be a non-negative finite number",
      dependencies,
      options,
      initialVariables
    );
  }

  const identity = baseResult(input.testCase, input.endpointId, dependencies, options);
  const started = dependencies.now();
  const retry = resolveRetryPolicy(options.retry);
  const attempts: TestAttemptRecord[] = [];
  let durationMs = 0;
  let finalError: unknown;
  let finalErrorCode: TestCaseRunResult["errorCode"];

  for (let attempt = 1; attempt <= retry.maxAttempts; attempt += 1) {
    emitCase(input, "running", dependencies, options, { attempt });
    const attemptStarted = attempt === 1 ? started : dependencies.now();
    let execution: RequestExecutionResult;
    try {
      execution = await executeWithControls(
        (signal) =>
          executeRequest(input, {
            signal,
            variables: initialVariables,
            iterationId: options.progressContext?.iterationId,
            dataRowId: options.progressContext?.dataRowId,
            executionId: options.progressContext?.executionId,
          }),
        options
      );
    } catch (error) {
      const completed = dependencies.now();
      const record = attemptErrorRecord(
        attempt,
        attemptStarted,
        completed,
        error,
        options
      );
      attempts.push(record);
      durationMs += record.durationMs;
      const code = executionErrorCode(error);
      if (attempt < retry.maxAttempts && shouldRetryError(code, retry)) {
        try {
          await waitForRetry(retry.delayMs, options.signal);
          continue;
        } catch (delayError) {
          finalError = delayError;
          break;
        }
      }
      finalError = error;
      break;
    }

    try {
      const completed = dependencies.now();
      durationMs += execution.response.durationMs;
      attempts.push({
        attempt,
        outcome: "response",
        startedAt: attemptStarted.toISOString(),
        completedAt: completed.toISOString(),
        durationMs: execution.response.durationMs,
        statusCode: execution.response.status,
      });
      if (
        attempt < retry.maxAttempts &&
        shouldRetryStatus(execution.response.status, retry)
      ) {
        try {
          await waitForRetry(retry.delayMs, options.signal);
          continue;
        } catch (error) {
          finalError = error;
          break;
        }
      }
      const executionEvidence: EvidenceOptions = {
        ...options.evidence,
        secretValues: [
          ...(options.evidence?.secretValues ?? []),
          ...(execution.secretValues ?? []),
        ],
      };
      const assertionResults = evaluateAssertions(
        execution.testCase?.assertions ?? input.testCase.assertions,
        execution.response,
        { now: () => completed.getTime() }
      );
      const extracted = applyResponseExtractions(
        initialVariables,
        execution.response,
        options.extractions ?? [],
        executionEvidence
      );
      const extractionResults = storeExtractionResults(
        extracted.results,
        executionEvidence
      );
      const extractionFailure = extractionResults.find((result) => !result.success);
      const status: TestCaseRunResult["status"] = extractionFailure
        ? "error"
        : assertionResults.every((assertion) => assertion.passed)
          ? "passed"
          : "failed";
      const extractionError = extractionFailure
        ? redactAndBoundError(
            `Response extraction failed: ${extractionFailure.message}`,
            options.evidence
          )
        : undefined;
      const result = immutableSnapshot({
        ...identity,
        status,
        startedAt: started.toISOString(),
        completedAt: completed.toISOString(),
        durationMs,
        request: redactAndBoundRequest(execution.request, executionEvidence),
        response: redactAndBoundResponse(execution.response, executionEvidence),
        assertionResults: redactAndBoundAssertions(assertionResults, executionEvidence),
        attemptCount: attempts.length,
        attempts,
        ...(extractionResults.length > 0 ? { extractionResults } : {}),
        ...(extractionFailure
          ? {
              error: extractionError?.value,
              errorCode: "extraction" as const,
              ...(extractionError?.truncation
                ? { errorTruncation: extractionError.truncation }
                : {}),
            }
          : {}),
      });
      emitCase(input, "completed", dependencies, options, { status });
      return { result, variables: extracted.context };
    } catch (processingError) {
      finalError = new Error(
        `Response processing failed: ${errorMessage(processingError)}`
      );
      finalErrorCode = "configuration";
      break;
    }
  }

  const completed = dependencies.now();
  const storedError = redactAndBoundError(
    errorMessage(finalError),
    options.evidence
  );
  const code = finalErrorCode ?? executionErrorCode(finalError);
  const result = immutableSnapshot({
    ...identity,
    status: "error" as const,
    startedAt: started.toISOString(),
    completedAt: completed.toISOString(),
    durationMs,
    assertionResults: [],
    attemptCount: attempts.length,
    attempts,
    error: storedError.value,
    errorCode: code,
    ...(storedError.truncation
      ? { errorTruncation: storedError.truncation }
      : {}),
  });
  emitCase(input, "completed", dependencies, options, { status: "error" });
  return { result, variables: initialVariables };
}

export async function runTestCase(
  input: TestExecutionInput,
  executeRequest: RequestExecutor,
  dependencies: RunnerDependencies = defaultRunnerDependencies,
  options: RunnerOptions = {}
): Promise<TestCaseRunResult> {
  return (await runTestCaseWithContext(input, executeRequest, dependencies, options))
    .result;
}

export { TestCanceledError, TestTimeoutError } from "./execution-control";
