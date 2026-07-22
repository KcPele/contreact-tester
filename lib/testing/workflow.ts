import {
  createSkippedTestCaseResult,
  defaultRunnerDependencies,
  runTestCaseWithContext,
  type RequestExecutor,
  type RunnerDependencies,
  type RunnerOptions,
} from "./case-runner";
import {
  type ResponseExtraction,
  type RuntimeVariableContext,
} from "./extraction";
import { completeRun, emitRunProgress } from "./run-lifecycle";
import { immutableSnapshot } from "./snapshots";
import type {
  ApiTestCase,
  ApiTestRun,
  TestCaseRunResult,
  WorkflowPhase,
} from "./types";

export type WorkflowCase = {
  phase: WorkflowPhase;
  testCase: ApiTestCase;
  extractions?: readonly ResponseExtraction[];
  safeAfterCancellation?: boolean;
};

export type RunTestWorkflowInput = {
  backendId: string;
  name: string;
  trigger: ApiTestRun["trigger"];
  cases: readonly WorkflowCase[];
  stopOnFailure: boolean;
  suiteId?: string;
  variables?: RuntimeVariableContext;
};

export type TestWorkflowOutcome = {
  run: ApiTestRun;
  variables: RuntimeVariableContext;
};

const phaseOrder: readonly WorkflowPhase[] = ["setup", "test", "teardown"];

function orderedCases(cases: readonly WorkflowCase[]): WorkflowCase[] {
  return phaseOrder.flatMap((phase) =>
    cases.filter((candidate) => candidate.phase === phase)
  );
}

function workflowSkipReason(
  phase: WorkflowPhase,
  canceled: boolean,
  safeAfterCancellation: boolean | undefined,
  setupFailed: boolean,
  testsStopped: boolean
): string | undefined {
  if (phase === "teardown" && canceled && !safeAfterCancellation) {
    return "Teardown is not marked safe after cancellation";
  }
  if (phase !== "teardown" && canceled) {
    return "Skipped because the workflow was canceled";
  }
  if (phase === "setup" && setupFailed) return "Skipped after setup failure";
  if (phase === "test" && setupFailed) {
    return "Skipped because setup did not complete";
  }
  if (phase === "test" && testsStopped) {
    return "Skipped after an earlier test failure";
  }
  return undefined;
}

export async function runTestWorkflow(
  rawInput: RunTestWorkflowInput,
  executeRequest: RequestExecutor,
  dependencies: RunnerDependencies = defaultRunnerDependencies,
  options: RunnerOptions = {}
): Promise<TestWorkflowOutcome> {
  const input = immutableSnapshot(rawInput);
  const cases = orderedCases(input.cases);
  const runId = dependencies.createId();
  emitRunProgress(options.onProgress, runId, "queued", dependencies);
  const started = dependencies.now();
  emitRunProgress(options.onProgress, runId, "running", dependencies);
  const results: TestCaseRunResult[] = [];
  let variables = immutableSnapshot(input.variables ?? options.variables ?? {});
  let setupFailed = false;
  let testsStopped = false;
  let canceled = options.signal?.aborted ?? false;

  for (let index = 0; index < cases.length; index += 1) {
    if (options.signal?.aborted) canceled = true;
    const workflowCase = cases[index];
    const { testCase, phase } = workflowCase;
    const skipReason = workflowSkipReason(
      phase,
      canceled,
      workflowCase.safeAfterCancellation,
      setupFailed,
      testsStopped
    );
    const caseOptions: RunnerOptions = {
      ...options,
      signal:
        phase === "teardown" && canceled && workflowCase.safeAfterCancellation
          ? undefined
          : options.signal,
      variables,
      extractions: workflowCase.extractions,
      progressContext: {
        runId,
        caseIndex: index,
        totalCases: cases.length,
        phase,
      },
    };

    if (skipReason) {
      results.push(
        createSkippedTestCaseResult(
          { testCase, endpointId: testCase.endpointId },
          skipReason,
          dependencies,
          caseOptions
        )
      );
      continue;
    }

    const outcome = await runTestCaseWithContext(
      { testCase, endpointId: testCase.endpointId },
      executeRequest,
      dependencies,
      caseOptions
    );
    results.push(outcome.result);
    variables = outcome.variables;
    if (outcome.result.errorCode === "canceled") canceled = true;
    if (phase === "setup" && outcome.result.status !== "passed") {
      setupFailed = true;
    }
    if (
      phase === "test" &&
      input.stopOnFailure &&
      (outcome.result.status === "failed" || outcome.result.status === "error")
    ) {
      testsStopped = true;
    }
  }

  const completed = dependencies.now();
  if (options.signal?.aborted) canceled = true;
  const run = completeRun({
    id: runId,
    suiteId: input.suiteId,
    backendId: input.backendId,
    name: input.name,
    trigger: input.trigger,
    startedAt: started,
    completedAt: completed,
    canceled,
    results,
  }, dependencies, options);
  return immutableSnapshot({ run, variables });
}
