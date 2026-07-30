import {
  defaultRunnerDependencies,
  runTestCaseWithContext,
  type RequestExecutor,
  type RunnerDependencies,
  type RunnerOptions,
} from "./case-runner";
import type { ResponseExtraction, RuntimeVariableContext } from "./extraction";
import { completeRun, emitRunProgress } from "./run-lifecycle";
import { immutableSnapshot } from "./snapshots";
import type { ContractExtraction } from "./contract-extraction";
import type { ContractCallOutcome, ContractTestCase } from "./contract-types";
import type { ApiTestCase, ApiTestRun, TestCaseRunResult, WorkflowPhase } from "./types";
import { runContractStep, runPollStep, skippedStep } from "./workflow-steps";
import {
  evaluateWorkflowConditions,
  type WorkflowCondition,
} from "./workflow-conditions";

type WorkflowStepCommon = {
  phase: WorkflowPhase;
  stepId?: string;
  executionId?: string;
  enabled?: boolean;
  conditions?: readonly WorkflowCondition[];
  safeAfterCancellation?: boolean;
};

/**
 * A workflow step is an HTTP call, a contract call, or a bounded poll.
 *
 * All three share one variable scope and one result list, which is the whole
 * point: a value decoded from a contract event can be templated into a later
 * request, and the run reports both domains together.
 *
 * `kind` is optional on HTTP steps so every existing caller keeps working.
 */
export type WorkflowCase = WorkflowStepCommon &
  (
    | {
        kind?: "http";
        testCase: ApiTestCase;
        extractions?: readonly ResponseExtraction[];
      }
    | {
        kind: "contract";
        contractId: string;
        contractCase: ContractTestCase;
        extractions?: readonly ContractExtraction[];
      }
    | {
        kind: "poll";
        /** Repeated until its assertions pass or the budget is spent. */
        testCase: ApiTestCase;
        timeoutMs: number;
        intervalMs: number;
        extractions?: readonly ResponseExtraction[];
      }
  );

/** Executes one contract step. Injected so the engine stays chain-agnostic. */
export type WorkflowContractExecutor = (
  step: { contractId: string; testCase: ContractTestCase },
  context: { variables: RuntimeVariableContext; signal?: AbortSignal }
) => Promise<{ result: TestCaseRunResult; outcome?: ContractCallOutcome }>;

export type WorkflowIteration = {
  id: string;
  rowId?: string;
  environment?: Readonly<Record<string, string>>;
  data?: Readonly<Record<string, string>>;
  variables?: RuntimeVariableContext;
  cases: readonly WorkflowCase[];
};

export type RunTestWorkflowInput = {
  backendId: string;
  name: string;
  trigger: ApiTestRun["trigger"];
  stopOnFailure: boolean;
  cases?: readonly WorkflowCase[];
  iterations?: readonly WorkflowIteration[];
  suiteId?: string;
  workflowId?: string;
  environmentId?: string;
  dataTableId?: string;
  variables?: RuntimeVariableContext;
};

/**
 * The contract executor lives in options, not input: the input is deep-frozen
 * into an immutable snapshot and that rejects functions by design.
 */
export type WorkflowRunOptions = RunnerOptions & {
  executeContract?: WorkflowContractExecutor;
};

export type TestWorkflowOutcome = {
  run: ApiTestRun;
  variables: RuntimeVariableContext;
};

const phaseOrder: readonly WorkflowPhase[] = ["setup", "test", "teardown"];

function orderedCases(cases: readonly WorkflowCase[]): WorkflowCase[] {
  return phaseOrder.flatMap((phase) => cases.filter((item) => item.phase === phase));
}

function normalizedIterations(input: RunTestWorkflowInput): WorkflowIteration[] {
  if (input.iterations) return input.iterations.map((item) => ({ ...item, cases: orderedCases(item.cases) }));
  return [{ id: input.workflowId ?? "default", cases: orderedCases(input.cases ?? []) }];
}

function structuralSkipReason(
  item: WorkflowCase,
  canceled: boolean,
  setupFailed: boolean,
  testsStopped: boolean
): string | undefined {
  if (item.phase === "teardown" && canceled && !item.safeAfterCancellation) {
    return "Teardown is not marked safe after cancellation";
  }
  if (item.phase !== "teardown" && canceled) return "Skipped because the workflow was canceled";
  if (item.phase === "setup" && setupFailed) return "Skipped after setup failure";
  if (item.phase === "test" && setupFailed) return "Skipped because setup did not complete";
  if (item.phase !== "teardown" && testsStopped) {
    return "Skipped after an earlier test failure";
  }
  return undefined;
}

function conditionSkipReason(
  item: WorkflowCase,
  iteration: WorkflowIteration,
  variables: RuntimeVariableContext,
  earlierStatus?: number
): string | undefined {
  if (item.enabled === false) return "Workflow step is disabled";
  const result = evaluateWorkflowConditions(item.conditions ?? [], {
    environment: iteration.environment ?? {},
    data: iteration.data ?? {},
    runtime: variables,
    earlierStatus,
  });
  return result.matches ? undefined : `Condition did not match: ${result.reason}`;
}

export async function runTestWorkflow(
  rawInput: RunTestWorkflowInput,
  executeRequest: RequestExecutor,
  dependencies: RunnerDependencies = defaultRunnerDependencies,
  options: WorkflowRunOptions = {}
): Promise<TestWorkflowOutcome> {
  const input = immutableSnapshot(rawInput);
  const iterations = normalizedIterations(input);
  const totalCases = iterations.reduce((count, item) => count + item.cases.length, 0);
  const runId = dependencies.createId();
  emitRunProgress(options.onProgress, runId, "queued", dependencies);
  const started = dependencies.now();
  emitRunProgress(options.onProgress, runId, "running", dependencies);
  const results: TestCaseRunResult[] = [];
  let finalVariables = immutableSnapshot(input.variables ?? options.variables ?? {});
  let canceled = options.signal?.aborted ?? false;
  let testsStopped = false;
  let caseIndex = 0;

  for (const iteration of iterations) {
    let variables = immutableSnapshot(iteration.variables ?? input.variables ?? options.variables ?? {});
    let setupFailed = false;
    let earlierStatus: number | undefined;

    for (const item of iteration.cases) {
      if (options.signal?.aborted) canceled = true;
      const skipReason = structuralSkipReason(item, canceled, setupFailed, testsStopped)
        ?? conditionSkipReason(item, iteration, variables, earlierStatus);
      const caseOptions: RunnerOptions = {
        ...options,
        signal: item.phase === "teardown" && canceled && item.safeAfterCancellation
          ? undefined
          : options.signal,
        variables,
        // Contract steps carry contract extractions, applied separately below.
        extractions: item.kind === "contract"
          ? undefined
          : item.extractions,
        progressContext: {
          runId,
          caseIndex,
          totalCases,
          phase: item.phase,
          stepId: item.stepId,
          iterationId: iteration.id,
          dataRowId: iteration.rowId,
          executionId: item.executionId,
        },
      };
      caseIndex += 1;

      if (skipReason) {
        results.push(skippedStep(item, skipReason, dependencies, caseOptions));
        continue;
      }

      if (item.kind === "contract") {
        const executed = await runContractStep(
          item, options.executeContract, variables, dependencies, caseOptions
        );
        results.push(executed.result);
        variables = executed.variables;
        if (executed.result.errorCode === "canceled") canceled = true;
        if (item.phase === "setup" && executed.result.status !== "passed") setupFailed = true;
        if (
          item.phase === "test" && input.stopOnFailure &&
          (executed.result.status === "failed" || executed.result.status === "error")
        ) testsStopped = true;
        continue;
      }

      const outcome = item.kind === "poll"
        ? await runPollStep(item, executeRequest, dependencies, caseOptions)
        : await runTestCaseWithContext(
            { testCase: item.testCase, endpointId: item.testCase.endpointId },
            executeRequest,
            dependencies,
            caseOptions
          );
      results.push(outcome.result);
      variables = outcome.variables;
      earlierStatus = outcome.result.response?.status ?? earlierStatus;
      if (outcome.result.errorCode === "canceled") canceled = true;
      if (item.phase === "setup" && outcome.result.status !== "passed") setupFailed = true;
      if (
        item.phase === "test" && input.stopOnFailure &&
        (outcome.result.status === "failed" || outcome.result.status === "error")
      ) testsStopped = true;
    }
    finalVariables = variables;
  }

  const run = completeRun({
    id: runId,
    suiteId: input.suiteId,
    workflowId: input.workflowId,
    environmentId: input.environmentId,
    dataTableId: input.dataTableId,
    backendId: input.backendId,
    name: input.name,
    trigger: input.trigger,
    startedAt: started,
    completedAt: dependencies.now(),
    canceled: canceled || Boolean(options.signal?.aborted),
    results,
  }, dependencies, options);
  return immutableSnapshot({ run, variables: finalVariables });
}
