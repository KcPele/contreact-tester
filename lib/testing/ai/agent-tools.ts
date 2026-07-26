import type { AiPrivacyPreferences, AiToolCall } from "@/lib/ai/types";
import {
  supervisedAgentToolSchemas,
  type SupervisedAgentToolArguments,
  type SupervisedAgentToolName,
} from "@/lib/ai/schemas/supervised-agent-tools";
import { evaluateAgentToolPolicy, type SupervisedAgentPolicy } from "./agent-policy";
import { sanitizeAgentEvidence } from "./agent-redaction";
import { supervisedAgentToolResultSchemas } from "./agent-tool-results";
import type {
  AgentToolExecutionContext,
  SafeRunSummary,
  SupervisedAgentToolExecutor,
} from "./agent-tool-types";

export type AgentToolDispatchResult =
  | {
      status: "ok";
      value: unknown;
      requestsConsumed: number;
      policyDecision: Extract<ReturnType<typeof evaluateAgentToolPolicy>, { outcome: "allowed" }>;
      runSummary?: SafeRunSummary;
      runEvidence?: { runId: string; caseResultIds: string[] };
    }
  | { status: "confirmation_required"; code: string; message: string; confirmationId: string }
  | { status: "error"; code: string; message: string };

function isToolName(value: string): value is SupervisedAgentToolName {
  return Object.hasOwn(supervisedAgentToolSchemas, value);
}

function freezeExecutionGrant<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) freezeExecutionGrant(child);
  }
  return value;
}

function constrainResultToScope(
  name: SupervisedAgentToolName,
  value: unknown,
  args: SupervisedAgentToolArguments[SupervisedAgentToolName],
  policy: SupervisedAgentPolicy,
  privacy: AiPrivacyPreferences
): unknown {
  if (name === "list_endpoints") {
    const requestedMethod = (args as SupervisedAgentToolArguments["list_endpoints"]).method;
    return (value as Array<{ endpointId: string; method: string }>).filter((item) =>
      (!requestedMethod || item.method === requestedMethod) && policy.allowedEndpoints.some((endpoint) =>
        endpoint.endpointId === item.endpointId && endpoint.methods.includes(item.method)
      )
    );
  }
  if (name === "list_tests") {
    return (value as Array<{ testCaseId: string; endpointId: string }>).filter((item) =>
      policy.allowedTests.some((test) =>
        test.testCaseId === item.testCaseId && test.endpointId === item.endpointId
      )
    );
  }
  if (name === "list_suites") {
    return (value as Array<{ suiteId: string }>).filter((item) =>
      policy.allowedSuites.some((suite) => suite.suiteId === item.suiteId)
    );
  }
  if (name === "get_endpoint_contract") {
    const expected = args as SupervisedAgentToolArguments["get_endpoint_contract"];
    const contract = value as { endpointId: string; method: string };
    return contract.endpointId === expected.endpointId && policy.allowedEndpoints.some((endpoint) =>
      endpoint.endpointId === contract.endpointId && endpoint.methods.includes(contract.method)
    ) ? contract : null;
  }
  if (name === "draft_test_cases") {
    const expected = args as SupervisedAgentToolArguments["draft_test_cases"];
    return (value as { endpointId: string }).endpointId === expected.endpointId ? value : null;
  }
  if (name === "run_test_cases") {
    const summary = value as SafeRunSummary;
    return !policy.allowedRuns.some((run) => run.runId === summary.runId) ? summary : null;
  }
  if (name === "explain_failures") {
    const requested = new Set(
      (args as SupervisedAgentToolArguments["explain_failures"]).caseResultIds
    );
    const explanation = value as { evidenceCaseResultIds: string[] };
    return explanation.evidenceCaseResultIds.every((id) => requested.has(id))
      ? explanation
      : null;
  }
  if (name !== "get_run_results") return value;
  const requestedRunId = (args as SupervisedAgentToolArguments["get_run_results"]).runId;
  const evidence = value as { cases: Array<{
    testCaseId: string;
    endpointId: string;
    request: { body: unknown } | null;
    response: { body: unknown } | null;
  }> };
  if ((value as SafeRunSummary).runId !== requestedRunId) return null;
  return {
    ...evidence,
    cases: evidence.cases.filter((item) => policy.allowedTests.some((test) =>
      test.testCaseId === item.testCaseId &&
      test.endpointId === item.endpointId &&
      (!item.request || test.method === (item.request as { method?: string }).method)
    )).map((item) => ({
      ...item,
      request: item.request && {
        ...item.request,
        body: privacy.shareRequestBodies ? item.request.body : "[OMITTED BY PRIVACY POLICY]",
      },
      response: item.response && {
        ...item.response,
        body: privacy.shareResponseBodies ? item.response.body : "[OMITTED BY PRIVACY POLICY]",
      },
    })),
  };
}

export async function dispatchAgentToolCall(
  call: AiToolCall,
  executor: SupervisedAgentToolExecutor,
  context: AgentToolExecutionContext,
  policy: SupervisedAgentPolicy,
  consumedRequests: number,
  privacy: AiPrivacyPreferences = { dataCollection: "deny", shareRequestBodies: false, shareResponseBodies: false }
): Promise<AgentToolDispatchResult> {
  if (!isToolName(call.name)) {
    return { status: "error", code: "unknown_tool", message: "Unknown agent tool." };
  }
  const parsedArgs = supervisedAgentToolSchemas[call.name].safeParse(call.arguments);
  if (!parsedArgs.success) {
    return { status: "error", code: "malformed_arguments", message: "Tool arguments violated the versioned contract." };
  }
  const sanitizedArgs = sanitizeAgentEvidence(parsedArgs.data);
  const reparsedArgs = supervisedAgentToolSchemas[call.name].safeParse(sanitizedArgs);
  if (!reparsedArgs.success) {
    return { status: "error", code: "unsafe_arguments", message: "Tool arguments contained unsafe content." };
  }
  const args = reparsedArgs.data as SupervisedAgentToolArguments[typeof call.name];
  const decision = evaluateAgentToolPolicy(call.name, args, policy, consumedRequests);
  if (decision.outcome === "denied") {
    return { status: "error", code: decision.code, message: decision.reason };
  }
  if (decision.outcome === "confirmation_required") {
    return {
      status: "confirmation_required",
      code: decision.code,
      message: decision.reason,
      confirmationId: decision.confirmationId,
    };
  }

  const executionContext = call.name === "run_test_cases"
    ? {
        ...context,
        executionGrant: freezeExecutionGrant({
          backendId: args.backendId,
          targets: (args as SupervisedAgentToolArguments["run_test_cases"]).targets,
          maxRequests: (args as SupervisedAgentToolArguments["run_test_cases"]).maxRequests,
          deadlineAt: context.deadlineAt,
        }),
      }
    : context;
  const value = await executor.execute(call.name, freezeExecutionGrant(args), executionContext);
  const parsedResult = supervisedAgentToolResultSchemas[call.name].safeParse(value);
  if (!parsedResult.success) {
    return { status: "error", code: "invalid_tool_output", message: "Tool output violated its safe contract." };
  }
  const constrained = constrainResultToScope(call.name, parsedResult.data, args, policy, privacy);
  if (constrained === null) {
    return { status: "error", code: "invalid_tool_output", message: "Tool output violated its safe scope." };
  }
  if (
    call.name === "run_test_cases" &&
    (constrained as SafeRunSummary).requestsMade >
      (args as SupervisedAgentToolArguments["run_test_cases"]).maxRequests
  ) {
    return { status: "error", code: "request_budget", message: "Executor exceeded its request grant." };
  }
  const sanitized = sanitizeAgentEvidence(constrained);
  const requestsConsumed = call.name === "run_test_cases"
    ? (args as SupervisedAgentToolArguments["run_test_cases"]).maxRequests
    : 0;
  return {
    status: "ok",
    value: sanitized,
    requestsConsumed,
    policyDecision: decision,
    ...(call.name === "run_test_cases" ? { runSummary: sanitized as SafeRunSummary } : {}),
    ...(call.name === "get_run_results" ? {
      runEvidence: {
        runId: (constrained as { runId: string }).runId,
        caseResultIds: (constrained as { cases: Array<{ caseResultId: string }> }).cases
          .map((item) => item.caseResultId),
      },
    } : {}),
  };
}
