import type { RunnerDependencies, RunnerOptions, RequestExecutor } from "./case-runner";
import { createSkippedTestCaseResult, runTestCaseWithContext } from "./case-runner";
import { applyContractExtractions } from "./contract-extraction";
import type { RuntimeVariableContext } from "./extraction";
import { storeExtractionResults } from "./extraction";
import type { TestCaseRunResult } from "./types";
import type { WorkflowCase, WorkflowContractExecutor } from "./workflow";

/**
 * Execution of the non-plain workflow step kinds.
 *
 * Kept beside `workflow.ts` so the orchestration loop there stays readable and
 * each step kind's rules live in one place.
 */

export function skippedStep(
  item: WorkflowCase,
  reason: string,
  dependencies: RunnerDependencies,
  options: RunnerOptions
): TestCaseRunResult {
  if (item.kind === "contract") {
    const now = dependencies.now().toISOString();
    return {
      id: dependencies.createId(),
      testCaseId: item.contractCase.id,
      endpointId: item.contractId,
      testCaseName: item.contractCase.name,
      status: "skipped",
      startedAt: now,
      completedAt: now,
      durationMs: 0,
      assertionResults: [],
      error: reason,
      ...(item.phase ? { phase: item.phase } : {}),
      ...(item.stepId ? { stepId: item.stepId } : {}),
    };
  }
  return createSkippedTestCaseResult(
    { testCase: item.testCase, endpointId: item.testCase.endpointId },
    reason,
    dependencies,
    options
  );
}

export async function runContractStep(
  item: Extract<WorkflowCase, { kind: "contract" }>,
  executeContract: WorkflowContractExecutor | undefined,
  variables: RuntimeVariableContext,
  dependencies: RunnerDependencies,
  options: RunnerOptions
): Promise<{ result: TestCaseRunResult; variables: RuntimeVariableContext }> {
  if (!executeContract) {
    const now = dependencies.now().toISOString();
    return {
      variables,
      result: {
        id: dependencies.createId(),
        testCaseId: item.contractCase.id,
        endpointId: item.contractId,
        testCaseName: item.contractCase.name,
        status: "error",
        startedAt: now,
        completedAt: now,
        durationMs: 0,
        assertionResults: [],
        // Failing loudly beats silently skipping: a workflow with contract
        // steps run without a chain executor is a configuration mistake.
        error: "This workflow has contract steps but no contract executor was provided",
        errorCode: "configuration",
        ...(item.phase ? { phase: item.phase } : {}),
        ...(item.stepId ? { stepId: item.stepId } : {}),
      },
    };
  }

  const executed = await executeContract(
    { contractId: item.contractId, testCase: item.contractCase },
    { variables, ...(options.signal ? { signal: options.signal } : {}) }
  );

  let nextVariables = variables;
  let result: TestCaseRunResult = {
    ...executed.result,
    ...(item.phase ? { phase: item.phase } : {}),
    ...(item.stepId ? { stepId: item.stepId } : {}),
  };

  const extractions = item.extractions ?? [];
  if (extractions.length > 0 && executed.outcome) {
    const applied = applyContractExtractions(
      variables, executed.outcome, extractions
    );
    nextVariables = applied.context;
    const stored = storeExtractionResults(applied.results, options.evidence);
    result = { ...result, extractionResults: stored };
    // A failed extraction is a step failure: a later step templating that
    // variable would otherwise fail somewhere far from the real cause.
    if (applied.results.some((entry) => !entry.success) && result.status === "passed") {
      result = { ...result, status: "failed" };
    }
  }

  return { result, variables: nextVariables };
}

/**
 * Repeats a case until its assertions pass or the budget is spent.
 *
 * Chain state settles asynchronously, so a backend that reflects an on-chain
 * event is not immediately consistent. This is bounded and explicit rather than
 * a sleep: the deadline and interval are part of the step.
 */
export async function runPollStep(
  item: Extract<WorkflowCase, { kind: "poll" }>,
  executeRequest: RequestExecutor,
  dependencies: RunnerDependencies,
  options: RunnerOptions
): Promise<{ result: TestCaseRunResult; variables: RuntimeVariableContext }> {
  const deadline = dependencies.now().getTime() + item.timeoutMs;
  let attempts = 0;
  let last: Awaited<ReturnType<typeof runTestCaseWithContext>> | undefined;

  for (;;) {
    attempts += 1;
    last = await runTestCaseWithContext(
      { testCase: item.testCase, endpointId: item.testCase.endpointId },
      executeRequest,
      dependencies,
      options
    );
    if (last.result.status === "passed") break;
    if (last.result.errorCode === "canceled" || options.signal?.aborted) break;
    if (dependencies.now().getTime() + item.intervalMs > deadline) break;
    await new Promise((resolve) => setTimeout(resolve, item.intervalMs));
  }

  const suffix = attempts > 1 ? ` after ${attempts} attempts` : "";
  return {
    variables: last.variables,
    result: {
      ...last.result,
      attemptCount: attempts,
      ...(last.result.status !== "passed"
        ? {
            error: `${last.result.error ?? "Polling did not reach a passing state"}${
              suffix || ` within ${item.timeoutMs}ms`
            }`,
          }
        : {}),
    },
  };
}
