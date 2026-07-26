import type {
  SupervisedAgentToolArguments,
  SupervisedAgentToolName,
} from "@/lib/ai/schemas/supervised-agent-tools";
import { stableHash, stableJson } from "@/lib/swagger/hash";

export type AgentEnvironment =
  | "local"
  | "development"
  | "staging"
  | "preview"
  | "production";

export type AgentTargetSafety =
  | "read-only"
  | "state-changing"
  | "destructive"
  | "load"
  | "security";

export type SupervisedAgentPolicy = {
  backendId: string;
  environment: AgentEnvironment;
  allowedEndpoints: Array<{ endpointId: string; methods: string[]; safety: AgentTargetSafety }>;
  allowedTests: Array<{
    testCaseId: string;
    endpointId: string;
    method: string;
    safety: AgentTargetSafety;
  }>;
  allowedSuites: Array<{ suiteId: string; testCaseIds: string[] }>;
  allowedRuns: Array<{ runId: string; caseResultIds: string[] }>;
  approvals: Array<{
    confirmationId: string;
    approvedBy: string;
    approvedAt: string;
    expiresAt: string;
  }>;
  /** Opaque server-derived team/user binding; never sourced from model arguments. */
  approvalScope: string;
  evaluatedAt: string;
  maxRequests: number;
};

export type AgentPolicyDecision =
  | { outcome: "allowed"; approval?: SupervisedAgentPolicy["approvals"][number] }
  | {
      outcome: "denied";
      code: "backend_scope" | "endpoint_scope" | "method_scope" | "test_scope" |
        "suite_scope" | "run_scope" | "request_budget" | "production_target" |
        "destructive_target" | "prohibited_draft";
      reason: string;
    }
  | {
      outcome: "confirmation_required";
      code: "state_change";
      reason: string;
      confirmationId: string;
    };

const denied = (code: Extract<AgentPolicyDecision, { outcome: "denied" }>["code"], reason: string) =>
  ({ outcome: "denied" as const, code, reason });

function endpointAllowed(policy: SupervisedAgentPolicy, endpointId: string): boolean {
  return policy.allowedEndpoints.some((endpoint) => endpoint.endpointId === endpointId);
}

function backendDecision(backendId: string, policy: SupervisedAgentPolicy): AgentPolicyDecision | null {
  return backendId === policy.backendId
    ? null
    : denied("backend_scope", "Tool access is restricted to the active backend.");
}

export function evaluateAgentToolPolicy<Name extends SupervisedAgentToolName>(
  name: Name,
  args: SupervisedAgentToolArguments[Name],
  policy: SupervisedAgentPolicy,
  consumedRequests: number
): AgentPolicyDecision {
  const scoped = backendDecision(args.backendId, policy);
  if (scoped) return scoped;

  if (name === "get_endpoint_contract" || name === "draft_test_cases") {
    const endpointId = (args as { endpointId: string }).endpointId;
    if (!endpointAllowed(policy, endpointId)) {
      return denied("endpoint_scope", "Endpoint is outside the active allowlist.");
    }
  }
  if (name === "list_tests") {
    const endpointId = (args as SupervisedAgentToolArguments["list_tests"]).endpointId;
    if (endpointId && !endpointAllowed(policy, endpointId)) {
      return denied("endpoint_scope", "Endpoint is outside the active allowlist.");
    }
  }
  if (name === "draft_test_cases") {
    const cases = (args as SupervisedAgentToolArguments["draft_test_cases"]).cases;
    if (cases.some((draft) => ["destructive", "load", "security"].includes(draft.safety))) {
      return denied("prohibited_draft", "Destructive, load, and security drafts are out of scope.");
    }
  }
  if (name === "get_run_results" || name === "explain_failures") {
    const run = policy.allowedRuns.find((item) => item.runId === (args as { runId: string }).runId);
    if (!run) {
      return denied("run_scope", "Run is outside the active backend scope.");
    }
    if (
      name === "explain_failures" &&
      !(args as SupervisedAgentToolArguments["explain_failures"]).caseResultIds.every((id) =>
        run.caseResultIds.includes(id)
      )
    ) return denied("run_scope", "Failure evidence is outside the authorized run scope.");
  }
  if (name !== "run_test_cases") return { outcome: "allowed" };

  const run = args as SupervisedAgentToolArguments["run_test_cases"];
  if (policy.environment === "production") {
    return denied("production_target", "AI-directed execution is disabled in production.");
  }
  const suite = run.suiteId
    ? policy.allowedSuites.find((item) => item.suiteId === run.suiteId)
    : undefined;
  if (run.suiteId && !suite) {
    return denied("suite_scope", "Suite is outside the active allowlist.");
  }
  if (suite) {
    const submitted = [...new Set(run.targets.map((target) => target.testCaseId))].sort();
    const authorized = [...new Set(suite.testCaseIds)].sort();
    if (
      submitted.length !== authorized.length ||
      submitted.some((testCaseId, index) => testCaseId !== authorized[index])
    ) {
      return denied("suite_scope", "Suite runs must include the complete authorized target set.");
    }
  }
  if (run.maxRequests + consumedRequests > policy.maxRequests) {
    return denied("request_budget", "Run request exceeds the remaining request budget.");
  }
  for (const target of run.targets) {
    const endpoint = policy.allowedEndpoints.find((item) => item.endpointId === target.endpointId);
    if (!endpoint) return denied("endpoint_scope", "Endpoint is outside the active allowlist.");
    if (!endpoint.methods.includes(target.method)) {
      return denied("method_scope", "HTTP method is outside the endpoint allowlist.");
    }
    const test = policy.allowedTests.find((item) =>
      item.testCaseId === target.testCaseId &&
      item.endpointId === target.endpointId &&
      item.method === target.method
    );
    if (!test) {
      return denied("test_scope", "Test case is outside the active allowlist.");
    }
    if (
      [endpoint.safety, test.safety].some((safety) =>
        ["destructive", "load", "security"].includes(safety)
      ) || target.method === "DELETE"
    ) {
      return denied("destructive_target", "Destructive HTTP methods cannot be agent-executed.");
    }
  }
  if (run.targets.some((target) => {
    const test = policy.allowedTests.find((item) => item.testCaseId === target.testCaseId);
    const endpoint = policy.allowedEndpoints.find((item) => item.endpointId === target.endpointId);
    return test?.safety === "state-changing" ||
      endpoint?.safety === "state-changing" ||
      ["POST", "PUT", "PATCH"].includes(target.method);
  })) {
    const confirmationId = `agent-confirm-${stableHash(stableJson({
      backendId: policy.backendId,
      environment: policy.environment,
      approvalScope: policy.approvalScope,
      run,
    }))}`;
    const approval = policy.approvals.find((item) =>
      item.confirmationId === confirmationId &&
      Date.parse(item.expiresAt) > Date.parse(policy.evaluatedAt)
    );
    if (!approval) {
      return {
        outcome: "confirmation_required",
        code: "state_change",
        reason: "State-changing execution requires explicit user confirmation.",
        confirmationId,
      };
    }
    return { outcome: "allowed", approval };
  }
  return { outcome: "allowed" };
}
