import "server-only";

import { AiGatewayError } from "@/lib/ai/errors";
import type {
  SupervisedAgentToolArguments,
  SupervisedAgentToolName,
} from "@/lib/ai/schemas/supervised-agent-tools";
import type { TestingProjectManifest } from "@/lib/testing/project-manifest";
import type { ApiTestRun, TestCaseRunResult } from "@/lib/testing/types";
import type {
  AgentToolExecutionContext,
  AgentToolResultByName,
  SafeEndpointContract,
  SafeEndpointSummary,
  SafeFailureExplanation,
  SafeRunEvidence,
  SafeRunSummary,
  SafeSuiteSummary,
  SafeTestSummary,
  SupervisedAgentToolExecutor,
} from "./agent-tool-types";

/**
 * The host side of the supervised agent.
 *
 * Everything the agent can see comes from the stored portable project and the
 * stored runs — both already team-scoped and stripped of base URLs, tokens, and
 * samples. The agent never receives evidence chosen by the caller, and it can
 * never widen its own scope: arguments name ids, and ids are resolved here
 * against what this team actually has.
 *
 * Two capabilities are deliberately withheld:
 *
 * - **Drafting never persists.** `draft_test_cases` returns proposals marked
 *   review-only; saving them is a human action in the UI.
 * - **Execution is opt-in and configured.** `run_test_cases` needs both a
 *   policy-approved grant and a server-side target. Without a configured base
 *   URL it fails closed with a reason, rather than inventing a target.
 */

export type AgentRunExecutor = (input: {
  manifest: TestingProjectManifest;
  testCaseIds: readonly string[];
  maxRequests: number;
  signal: AbortSignal;
}) => Promise<ApiTestRun>;

export type AgentExecutorDependencies = {
  manifest: TestingProjectManifest;
  /** Runs already recorded for this team and backend. */
  loadRun: (runId: string) => Promise<ApiTestRun | null>;
  /** Absent when the server has no configured target for this backend. */
  runTests?: AgentRunExecutor;
  /** Records completed agent runs so the next tool call can read them. */
  onRunCompleted?: (run: ApiTestRun) => Promise<void>;
};

const DESTRUCTIVE_METHODS = new Set(["DELETE"]);
const MAX_SUMMARY_ITEMS = 100;

function scopeError(message: string): AiGatewayError {
  return new AiGatewayError({ code: "policy_blocked", message });
}

function endpointSummary(
  endpoint: TestingProjectManifest["endpoints"][number]
): SafeEndpointSummary {
  return {
    endpointId: endpoint.id,
    method: endpoint.method,
    path: endpoint.path,
    summary: endpoint.name,
    destructive: DESTRUCTIVE_METHODS.has(endpoint.method),
  };
}

function runSummary(run: ApiTestRun, requestsMade: number): SafeRunSummary {
  return {
    runId: run.id,
    status: run.status,
    total: run.total,
    passed: run.passed,
    failed: run.failed,
    errors: run.errors,
    skipped: run.skipped,
    durationMs: run.durationMs ?? null,
    requestsMade,
  };
}

/**
 * Case evidence, bounded and value-light.
 *
 * Request and response bodies are already redacted by the run recorder, but the
 * agent is given the status, the assertion outcome, and the message — the parts
 * that explain a failure — rather than whole payloads it does not need.
 */
function caseEvidence(result: TestCaseRunResult): SafeRunEvidence["cases"][number] {
  return {
    caseResultId: result.id,
    testCaseId: result.testCaseId,
    endpointId: result.endpointId,
    status: result.status,
    message: result.error ?? "",
    request: result.request
      ? { method: result.request.method, path: result.request.url, body: null }
      : null,
    response: result.response
      ? { status: result.response.status, body: null, durationMs: result.response.durationMs }
      : null,
    assertions: result.assertionResults.map((assertion) => ({
      label: assertion.label,
      passed: assertion.passed,
      expected: assertion.expected ?? null,
      actual: assertion.actual ?? null,
      message: assertion.message,
    })),
  };
}

function explainFailures(
  run: ApiTestRun,
  caseResultIds: readonly string[]
): SafeFailureExplanation {
  const selected = run.results.filter((result) => caseResultIds.includes(result.id));
  if (selected.length === 0) {
    throw scopeError("No case result in this run matches the requested ids.");
  }
  const failed = selected.filter(
    (result) => result.status === "failed" || result.status === "error"
  );
  const failedAssertions = failed.flatMap((result) =>
    result.assertionResults.filter((assertion) => !assertion.passed)
  );
  return {
    // Deterministic, not generated: the tool reports what the evidence says and
    // leaves interpretation to the model, which must cite this back.
    summary: `${failed.length} of ${selected.length} selected case(s) did not pass.`,
    likelyCauses: [
      ...new Set(
        failedAssertions.map((assertion) => `${assertion.kind}: ${assertion.message}`)
      ),
    ].slice(0, 8),
    evidenceCaseResultIds: failed.map((result) => result.id),
    recommendations: [],
  };
}

export function createAgentToolExecutor(
  dependencies: AgentExecutorDependencies
): SupervisedAgentToolExecutor {
  const { manifest } = dependencies;
  const endpointsById = new Map(manifest.endpoints.map((entry) => [entry.id, entry]));
  const casesById = new Map(manifest.testCases.map((entry) => [entry.id, entry]));

  function requireBackend(backendId: string): void {
    if (backendId !== manifest.backend.id) {
      throw scopeError("The agent may only inspect the backend its run was scoped to.");
    }
  }

  async function run<Name extends SupervisedAgentToolName>(
    name: Name,
    args: SupervisedAgentToolArguments[Name],
    context: AgentToolExecutionContext
  ): Promise<AgentToolResultByName[Name]> {
    switch (name) {
      case "list_endpoints": {
        const value = args as SupervisedAgentToolArguments["list_endpoints"];
        requireBackend(value.backendId);
        const filtered = manifest.endpoints.filter(
          (endpoint) => value.method === null || endpoint.method === value.method
        );
        return filtered
          .slice(0, MAX_SUMMARY_ITEMS)
          .map(endpointSummary) as AgentToolResultByName[Name];
      }

      case "get_endpoint_contract": {
        const value = args as SupervisedAgentToolArguments["get_endpoint_contract"];
        requireBackend(value.backendId);
        const endpoint = endpointsById.get(value.endpointId);
        if (!endpoint) throw scopeError("That endpoint is not in this backend's project.");
        const contract: SafeEndpointContract = {
          ...endpointSummary(endpoint),
          parameters: endpoint.parameters
            .filter((parameter) => parameter.location === "path" || parameter.location === "query")
            .map((parameter) => ({
              name: parameter.name,
              location: parameter.location as "path" | "query",
              required: parameter.required,
            })),
          responseStatuses: endpoint.responses.map((response) => response.status),
          authenticationRequired: endpoint.parameters.some(
            (parameter) =>
              parameter.location === "header" &&
              /^(authorization|x-api-key|api-key|x-auth-token)$/i.test(parameter.name)
          ),
        };
        return contract as AgentToolResultByName[Name];
      }

      case "list_tests": {
        const value = args as SupervisedAgentToolArguments["list_tests"];
        requireBackend(value.backendId);
        const tests: SafeTestSummary[] = manifest.testCases
          .filter((entry) => value.endpointId === null || entry.endpointId === value.endpointId)
          .slice(0, MAX_SUMMARY_ITEMS)
          .map((entry) => ({
            testCaseId: entry.id,
            endpointId: entry.endpointId,
            name: entry.name,
            enabled: entry.enabled,
            source: entry.source,
          }));
        return tests as AgentToolResultByName[Name];
      }

      case "list_suites": {
        const value = args as SupervisedAgentToolArguments["list_suites"];
        requireBackend(value.backendId);
        const suites: SafeSuiteSummary[] = manifest.suites
          .slice(0, MAX_SUMMARY_ITEMS)
          .map((suite) => ({
            suiteId: suite.id,
            name: suite.name,
            enabledTestCount: suite.testCaseIds.filter(
              (id) => casesById.get(id)?.enabled
            ).length,
          }));
        return suites as AgentToolResultByName[Name];
      }

      case "draft_test_cases": {
        const value = args as SupervisedAgentToolArguments["draft_test_cases"];
        requireBackend(value.backendId);
        if (!endpointsById.has(value.endpointId)) {
          throw scopeError("That endpoint is not in this backend's project.");
        }
        // Nothing is written. Drafts become cases only when a human approves
        // them in the review surface.
        return {
          draftOnly: true,
          requiresReview: true,
          endpointId: value.endpointId,
          cases: value.cases,
        } as AgentToolResultByName[Name];
      }

      case "run_test_cases": {
        const value = args as SupervisedAgentToolArguments["run_test_cases"];
        requireBackend(value.backendId);
        if (!dependencies.runTests) {
          throw new AiGatewayError({
            code: "configuration_error",
            message:
              "This server has no configured target for the backend, so the agent cannot execute tests.",
          });
        }
        const grant = context.executionGrant;
        if (!grant || grant.backendId !== value.backendId) {
          throw scopeError("Test execution requires an approved, backend-scoped grant.");
        }
        const granted = new Set(grant.targets.map((target) => target.testCaseId));
        const testCaseIds = value.targets.map((target) => target.testCaseId);
        if (testCaseIds.some((id) => !granted.has(id))) {
          throw scopeError("The run targets a test the approved grant does not cover.");
        }
        const executed = await dependencies.runTests({
          manifest,
          testCaseIds,
          maxRequests: Math.min(value.maxRequests, grant.maxRequests),
          signal: context.signal,
        });
        await dependencies.onRunCompleted?.(executed);
        return runSummary(executed, executed.results.length) as AgentToolResultByName[Name];
      }

      case "get_run_results": {
        const value = args as SupervisedAgentToolArguments["get_run_results"];
        requireBackend(value.backendId);
        const stored = await dependencies.loadRun(value.runId);
        if (!stored || stored.backendId !== value.backendId) {
          throw scopeError("That run is not available for this backend.");
        }
        const evidence: SafeRunEvidence = {
          ...runSummary(stored, stored.results.length),
          cases: stored.results.slice(0, 50).map(caseEvidence),
        };
        return evidence as AgentToolResultByName[Name];
      }

      case "explain_failures": {
        const value = args as SupervisedAgentToolArguments["explain_failures"];
        requireBackend(value.backendId);
        const stored = await dependencies.loadRun(value.runId);
        if (!stored || stored.backendId !== value.backendId) {
          throw scopeError("That run is not available for this backend.");
        }
        return explainFailures(stored, value.caseResultIds) as AgentToolResultByName[Name];
      }

      default:
        throw scopeError("Unsupported agent tool.");
    }
  }

  return { execute: run };
}
