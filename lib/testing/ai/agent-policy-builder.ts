import "server-only";

import type { TestingProjectManifest } from "@/lib/testing/project-manifest";
import type { ApiTestRun } from "@/lib/testing/types";
import type {
  AgentEnvironment,
  AgentTargetSafety,
  SupervisedAgentPolicy,
} from "./agent-policy";

/**
 * The agent's scope, derived from the team's own project rather than declared
 * by the caller.
 *
 * The request names a backend; everything the agent is allowed to touch is then
 * computed here from what that backend actually contains. A request cannot add
 * an endpoint to its own allowlist, because the allowlist is not in the request.
 *
 * Safety is inferred from the HTTP method, deliberately pessimistically: an
 * unknown method is treated as state-changing, so a new verb defaults to
 * needing approval rather than to running unattended.
 */

const READ_ONLY_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function safetyForMethod(method: string): AgentTargetSafety {
  if (method === "DELETE") return "destructive";
  if (READ_ONLY_METHODS.has(method)) return "read-only";
  return "state-changing";
}

export function readAgentEnvironment(
  environment: Record<string, string | undefined> = process.env
): AgentEnvironment {
  const declared = environment.AI_AGENT_ENVIRONMENT?.trim().toLowerCase();
  const known: AgentEnvironment[] = [
    "local",
    "development",
    "staging",
    "preview",
    "production",
  ];
  if (declared && (known as string[]).includes(declared)) {
    return declared as AgentEnvironment;
  }
  // Unset means production. Assuming a safe environment is how an agent ends
  // up running state-changing tests against real data.
  return environment.NODE_ENV === "production" ? "production" : "development";
}

export function buildAgentPolicy(input: {
  manifest: TestingProjectManifest;
  runs: readonly ApiTestRun[];
  approvals: SupervisedAgentPolicy["approvals"];
  approvalScope: string;
  maxRequests: number;
  now: Date;
  environment?: AgentEnvironment;
}): SupervisedAgentPolicy {
  const { manifest } = input;
  const endpointsById = new Map(manifest.endpoints.map((entry) => [entry.id, entry]));

  return {
    backendId: manifest.backend.id,
    environment: input.environment ?? readAgentEnvironment(),
    allowedEndpoints: manifest.endpoints.map((endpoint) => ({
      endpointId: endpoint.id,
      methods: [endpoint.method],
      safety: safetyForMethod(endpoint.method),
    })),
    // Only enabled cases are reachable. A disabled case is one somebody chose
    // not to run, and the agent does not get to overrule that.
    allowedTests: manifest.testCases
      .filter((testCase) => testCase.enabled && endpointsById.has(testCase.endpointId))
      .map((testCase) => {
        const method = endpointsById.get(testCase.endpointId)!.method;
        return {
          testCaseId: testCase.id,
          endpointId: testCase.endpointId,
          method,
          safety: safetyForMethod(method),
        };
      }),
    allowedSuites: manifest.suites.map((suite) => ({
      suiteId: suite.id,
      testCaseIds: [...suite.testCaseIds],
    })),
    allowedRuns: input.runs.map((run) => ({
      runId: run.id,
      caseResultIds: run.results.map((result) => result.id),
    })),
    approvals: input.approvals,
    approvalScope: input.approvalScope,
    evaluatedAt: input.now.toISOString(),
    maxRequests: input.maxRequests,
  };
}
