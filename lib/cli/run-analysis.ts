import { evaluateAssertions } from "@/lib/testing/assertions";
import {
  aggregateGateFailed,
  evaluateAggregateAssertions,
  formatAggregateReport,
  type AggregateEvaluationReport,
} from "@/lib/testing/aggregate-assertions";
import {
  analyzeUndocumentedBehaviour,
  formatUndocumentedReport,
  type UndocumentedBehaviourReport,
} from "@/lib/testing/undocumented-behaviour";
import {
  failureSignature,
  formatShrinkResults,
  shrinkFailingRequest,
  type ShrinkResult,
} from "@/lib/testing/shrink";
import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import type { ApiTestRun, TestCaseRunResult, TestRequestRecord } from "@/lib/testing/types";
import { portableEndpointToConfig } from "./portable-endpoint";

/**
 * The analysis a headless run performs after the requests are done.
 *
 * All three parts answer questions a pass/fail list cannot: did the run as a
 * whole stay inside its budgets, did the API do anything it never documented,
 * and what is the smallest request that still reproduces each failure.
 */

export type RunAnalysis = {
  aggregate: AggregateEvaluationReport;
  undocumented: UndocumentedBehaviourReport;
  shrunk: ShrinkResult[];
};

export function analyzeRun(
  run: ApiTestRun,
  content: TestingProjectContent
): Omit<RunAnalysis, "shrunk"> {
  const endpoints = content.endpoints.map(portableEndpointToConfig);
  const undocumented = analyzeUndocumentedBehaviour({ endpoints, run });
  const aggregate = evaluateAggregateAssertions(content.aggregateAssertions ?? [], {
    run,
    excludedCaseIds: (content.quarantine ?? []).map((entry) => entry.testCaseId),
    undocumentedFindingCount: undocumented.findings.length,
  });
  return { aggregate, undocumented };
}

export function formatRunAnalysis(analysis: RunAnalysis): string {
  return [
    ...formatAggregateReport(analysis.aggregate),
    ...(analysis.undocumented.findings.length > 0
      ? formatUndocumentedReport(analysis.undocumented)
      : []),
    ...formatShrinkResults(analysis.shrunk),
  ].join("\n");
}

/** A failed threshold fails the build exactly like a failed assertion does. */
export function analysisGateFailed(analysis: Pick<RunAnalysis, "aggregate">): boolean {
  return aggregateGateFailed(analysis.aggregate);
}

export type ShrinkExecutor = (
  request: TestRequestRecord
) => Promise<{ status: number; headers: Record<string, string>; body: unknown; durationMs: number } | undefined>;

/**
 * Minimises every failure in a run.
 *
 * Each candidate request is replayed and the *case's own assertions* are
 * re-evaluated against the response, so "still fails the same way" means the
 * same assertions failed — not merely that the status is still an error.
 */
export async function shrinkRunFailures(input: {
  run: ApiTestRun;
  content: TestingProjectContent;
  execute: ShrinkExecutor;
  budgetPerFailure?: number;
  maxFailures?: number;
}): Promise<ShrinkResult[]> {
  const endpoints = new Map(
    input.content.endpoints.map((definition) => [
      definition.id,
      portableEndpointToConfig(definition),
    ])
  );
  const casesById = new Map(input.content.testCases.map((testCase) => [testCase.id, testCase]));
  const failures = input.run.results.filter(
    (result): result is TestCaseRunResult & { request: TestRequestRecord } =>
      Boolean(result.request) && failureSignature(result) !== undefined
  );

  const results: ShrinkResult[] = [];
  for (const failure of failures.slice(0, input.maxFailures ?? 10)) {
    const testCase = casesById.get(failure.testCaseId);
    if (!testCase) continue;
    const endpoint = endpoints.get(failure.endpointId);
    const shrunk = await shrinkFailingRequest({
      result: failure,
      request: failure.request,
      options: {
        ...(input.budgetPerFailure ? { budget: input.budgetPerFailure } : {}),
        ...(endpoint ? { endpoint } : {}),
      },
      verify: async (candidate) => {
        const response = await input.execute(candidate);
        if (!response) return undefined;
        const assertionResults = evaluateAssertions(testCase.assertions, {
          status: response.status,
          headers: response.headers,
          body: response.body,
          durationMs: response.durationMs,
        });
        const failed = assertionResults.filter((entry) => !entry.passed);
        if (failed.length === 0) return undefined;
        return {
          status: response.status,
          failedAssertionIds: failed.map((entry) => entry.assertionId).sort(),
        };
      },
    });
    if (shrunk) results.push(shrunk);
  }
  return results;
}
