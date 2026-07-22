import {
  createSkippedTestCaseResult,
  defaultRunnerDependencies,
  runTestCase,
  type RequestExecutor,
  type RunnerDependencies,
  type RunnerOptions,
} from "./case-runner";
import { completeRun, emitRunProgress } from "./run-lifecycle";
import { immutableSnapshot } from "./snapshots";
import type { ApiTestCase, ApiTestRun, TestCaseRunResult } from "./types";

export type RunTestBatchInput = {
  backendId: string;
  name: string;
  trigger: ApiTestRun["trigger"];
  testCases: readonly ApiTestCase[];
  stopOnFailure: boolean;
  suiteId?: string;
};

export async function runTestBatch(
  rawInput: RunTestBatchInput,
  executeRequest: RequestExecutor,
  dependencies: RunnerDependencies = defaultRunnerDependencies,
  options: RunnerOptions = {}
): Promise<ApiTestRun> {
  const input = immutableSnapshot(rawInput);
  const id = dependencies.createId();
  emitRunProgress(options.onProgress, id, "queued", dependencies);
  const started = dependencies.now();
  emitRunProgress(options.onProgress, id, "running", dependencies);
  const results: TestCaseRunResult[] = [];
  let stopped = false;
  let canceled = options.signal?.aborted ?? false;

  for (let index = 0; index < input.testCases.length; index += 1) {
    if (options.signal?.aborted) canceled = true;
    const testCase = input.testCases[index];
    const caseOptions: RunnerOptions = {
      ...options,
      progressContext: {
        runId: id,
        caseIndex: index,
        totalCases: input.testCases.length,
      },
    };
    if (stopped || canceled) {
      results.push(
        createSkippedTestCaseResult(
          { testCase, endpointId: testCase.endpointId },
          canceled
            ? "Skipped because the run was canceled"
            : "Skipped after an earlier failure",
          dependencies,
          caseOptions
        )
      );
      continue;
    }

    const result = await runTestCase(
      { testCase, endpointId: testCase.endpointId },
      executeRequest,
      dependencies,
      caseOptions
    );
    results.push(result);
    canceled = result.errorCode === "canceled";
    stopped =
      input.stopOnFailure &&
      (result.status === "failed" || result.status === "error");
  }

  const completed = dependencies.now();
  if (options.signal?.aborted) canceled = true;
  return completeRun({
    id,
    suiteId: input.suiteId,
    backendId: input.backendId,
    name: input.name,
    trigger: input.trigger,
    startedAt: started,
    completedAt: completed,
    canceled,
    results,
  }, dependencies, options);
}

export {
  runTestCase,
  runTestCaseWithContext,
  TestCanceledError,
  TestTimeoutError,
} from "./case-runner";
export type {
  RequestExecutionContext,
  RequestExecutionResult,
  RequestExecutor,
  RunnerDependencies,
  RunnerOptions,
  TestCaseExecutionOutcome,
} from "./case-runner";
