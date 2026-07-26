import "server-only";

import { AiGatewayError } from "@/lib/ai/errors";
import type { AiModelGateway } from "@/lib/ai/gateway";
import {
  SUPERVISED_AGENT_PROMPT_NAME,
  SUPERVISED_AGENT_PROMPT_VERSION,
  buildSupervisedAgentPrompt,
} from "@/lib/ai/prompts/supervised-agent-v1";
import {
  SUPERVISED_AGENT_FINAL_OUTPUT_JSON_SCHEMA,
  supervisedAgentFinalOutputSchema,
  type SupervisedAgentFinalOutput,
} from "@/lib/ai/schemas/supervised-agent-output";
import {
  SUPERVISED_AGENT_TOOL_VERSION,
  supervisedAgentToolDefinitions,
} from "@/lib/ai/schemas/supervised-agent-tools";
import type { AiMessage, AiPrivacyPreferences, AiProviderPreferences } from "@/lib/ai/types";
import { stableHash, stableJson } from "@/lib/swagger/hash";
import type { SupervisedAgentPolicy } from "./agent-policy";
import {
  AGENT_REDACTION_POLICY_VERSION,
  sanitizeAgentEvidence,
  sanitizeAgentObjective,
} from "./agent-redaction";
import { dispatchAgentToolCall, type AgentToolDispatchResult } from "./agent-tools";
import type {
  AgentToolExecutionContext,
  SafeRunSummary,
  SupervisedAgentToolExecutor,
} from "./agent-tool-types";

export type AgentStopReason =
  | "completed"
  | "approval_required"
  | "policy_blocked"
  | "budget_exhausted"
  | "tool_limit"
  | "model_request_limit"
  | "repeated_tool_call"
  | "cancelled"
  | "timed_out"
  | "invalid_model_output"
  | "gateway_error";

export type SupervisedAgentActivity = Readonly<{
  sequence: number;
  timestamp: string;
  kind: "model_response" | "tool_result" | "stop";
  requestId?: string;
  toolCallId?: string;
  toolName?: string;
  arguments?: unknown;
  result?: unknown;
  code?: string;
}>;

export type SupervisedAgentLoopInput = {
  model: string;
  fallbackModels: string[];
  objective: string;
  provider: AiProviderPreferences;
  privacy: AiPrivacyPreferences;
  policy: SupervisedAgentPolicy;
  limits: {
    maxModelRequests: number;
    maxToolTurns: number;
    maxTokens: number;
    maxCostUsd: number;
    maxElapsedMs: number;
    maxOutputTokens: number;
  };
  userId?: string;
  modelPolicyHash: string;
};

export type SupervisedAgentLoopResult = Readonly<{
  stopReason: AgentStopReason;
  final?: SupervisedAgentFinalOutput;
  confirmation?: { confirmationId: string; reason: string };
  deterministicRuns: readonly SafeRunSummary[];
  activity: readonly SupervisedAgentActivity[];
  usage: Readonly<{
    modelRequests: number;
    toolTurns: number;
    testRequests: number;
    tokens: number;
    promptTokens: number;
    completionTokens: number;
    reasoningTokens: number;
    cachedTokens: number;
    costUsd: number;
    elapsedMs: number;
  }>;
  provenance: Readonly<{
    requestedModel: string;
    fallbackModels: readonly string[];
    resolvedModels: readonly string[];
    providers: readonly string[];
    requestIds: readonly string[];
    promptName: string;
    promptVersion: string;
    promptHash: string;
    toolVersion: string;
    inputHash: string;
    redactionPolicyVersion: string;
    modelPolicyHash: string;
    generationParameters: Readonly<{ temperature: number; maxOutputTokens: number }>;
    providerPolicyHash: string;
    startedAt: string;
    completedAt: string;
  }>;
}>;

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const item of Object.values(value as Record<string, unknown>)) deepFreeze(item);
  }
  return value;
}

function effectiveCost(result: { cost: { reportedUsd?: number; upstreamInferenceUsd?: number }; usage: { promptTokens: number; completionTokens: number } }, input: SupervisedAgentLoopInput) {
  return result.cost.reportedUsd ?? result.cost.upstreamInferenceUsd ?? (
    result.usage.promptTokens * (input.provider.maxPromptUsdPerMillionTokens ?? 0) +
    result.usage.completionTokens * (input.provider.maxCompletionUsdPerMillionTokens ?? 0)
  ) / 1_000_000;
}

export async function runSupervisedAgentLoop(
  input: SupervisedAgentLoopInput,
  gateway: AiModelGateway,
  executor: SupervisedAgentToolExecutor,
  context: AgentToolExecutionContext & { now?: () => Date }
): Promise<SupervisedAgentLoopResult> {
  const now = context.now ?? (() => new Date());
  const startedMs = Date.now();
  const deadlineSignal = AbortSignal.timeout(input.limits.maxElapsedMs);
  const signal = AbortSignal.any([context.signal, deadlineSignal]);
  const executionContext = { ...context, signal, deadlineAt: startedMs + input.limits.maxElapsedMs };
  const startedAt = now().toISOString();
  const objective = sanitizeAgentObjective(input.objective);
  const prompt = buildSupervisedAgentPrompt({
    objective,
    backendId: input.policy.backendId,
    environment: input.policy.environment,
  });
  const messages: AiMessage[] = [...prompt.messages];
  const activity: SupervisedAgentActivity[] = [];
  const deterministicRuns: SafeRunSummary[] = [];
  const requestIds: string[] = [];
  const resolvedModels = new Set<string>();
  const providers = new Set<string>();
  const repeatedCalls = new Map<string, number>();
  const activePolicy: SupervisedAgentPolicy = {
    ...input.policy,
    allowedRuns: input.policy.allowedRuns.map((run) => ({
      runId: run.runId,
      caseResultIds: [...run.caseResultIds],
    })),
  };
  let modelRequests = 0;
  let toolTurns = 0;
  let testRequests = 0;
  let tokens = 0;
  let promptTokensConsumed = 0;
  let completionTokens = 0;
  let reasoningTokens = 0;
  let cachedTokens = 0;
  let costUsd = 0;

  const elapsed = () => Date.now() - startedMs;
  const estimatedPromptTokens = () => messages.reduce(
    (total, message) => total + new TextEncoder().encode(stableJson(message)).length,
    0
  );
  const record = (item: Omit<SupervisedAgentActivity, "sequence" | "timestamp">) => {
    activity.push(deepFreeze({ sequence: activity.length + 1, timestamp: now().toISOString(), ...item }));
  };
  const finish = (
    stopReason: AgentStopReason,
    extra: { final?: SupervisedAgentFinalOutput; confirmation?: { confirmationId: string; reason: string } } = {}
  ) => {
    record({ kind: "stop", code: stopReason, ...(extra.final ? { result: extra.final } : {}) });
    return deepFreeze({
      stopReason,
      ...extra,
      deterministicRuns: [...deterministicRuns],
      activity: [...activity],
      usage: {
        modelRequests, toolTurns, testRequests, tokens, costUsd, elapsedMs: elapsed(),
        promptTokens: promptTokensConsumed, completionTokens, reasoningTokens, cachedTokens,
      },
      provenance: {
        requestedModel: input.model,
        fallbackModels: [...input.fallbackModels],
        resolvedModels: [...resolvedModels],
        providers: [...providers],
        requestIds: [...requestIds],
        promptName: SUPERVISED_AGENT_PROMPT_NAME,
        promptVersion: SUPERVISED_AGENT_PROMPT_VERSION,
        promptHash: prompt.hash,
        toolVersion: SUPERVISED_AGENT_TOOL_VERSION,
        inputHash: stableHash(stableJson({ objective, policy: input.policy })),
        redactionPolicyVersion: AGENT_REDACTION_POLICY_VERSION,
        modelPolicyHash: input.modelPolicyHash,
        generationParameters: { temperature: 0.1, maxOutputTokens: input.limits.maxOutputTokens },
        providerPolicyHash: stableHash(stableJson({ provider: input.provider, privacy: input.privacy })),
        startedAt,
        completedAt: now().toISOString(),
      },
    });
  };

  if (
    !objective ||
    input.provider.maxPromptUsdPerMillionTokens === undefined ||
    input.provider.maxCompletionUsdPerMillionTokens === undefined
  ) return finish("policy_blocked");

  for (;;) {
    if (signal.aborted) return finish(context.signal.aborted ? "cancelled" : "timed_out");
    if (elapsed() >= input.limits.maxElapsedMs) return finish("timed_out");
    if (modelRequests >= input.limits.maxModelRequests) return finish("model_request_limit");
    if (tokens >= input.limits.maxTokens || costUsd >= input.limits.maxCostUsd) {
      return finish("budget_exhausted");
    }
    const promptTokens = estimatedPromptTokens();
    const availableOutputTokens = Math.min(
      input.limits.maxOutputTokens,
      input.limits.maxTokens - tokens - promptTokens
    );
    const projectedCostUsd = (
      promptTokens * (input.provider.maxPromptUsdPerMillionTokens ?? 0) +
      availableOutputTokens * (input.provider.maxCompletionUsdPerMillionTokens ?? 0)
    ) / 1_000_000;
    if (availableOutputTokens < 1 || costUsd + projectedCostUsd > input.limits.maxCostUsd) {
      return finish("budget_exhausted");
    }

    let completion;
    try {
      completion = await gateway.complete({
        model: input.model,
        fallbackModels: input.fallbackModels,
        messages,
        output: {
          name: "supervised_agent_final_v1",
          schema: SUPERVISED_AGENT_FINAL_OUTPUT_JSON_SCHEMA,
          parse: (value) => supervisedAgentFinalOutputSchema.parse(value),
        },
        tools: supervisedAgentToolDefinitions(),
        toolChoice: "auto",
        provider: { ...input.provider, requireParameters: true },
        privacy: input.privacy,
        temperature: 0.1,
        maxOutputTokens: availableOutputTokens,
        userId: input.userId,
        timeoutMs: Math.max(1, input.limits.maxElapsedMs - elapsed()),
        signal,
      });
    } catch (error) {
      if (signal.aborted || (error instanceof AiGatewayError && error.code === "cancelled")) {
        return finish(context.signal.aborted ? "cancelled" : "timed_out");
      }
      if (error instanceof AiGatewayError && error.code === "timed_out") return finish("timed_out");
      return finish(error instanceof AiGatewayError && error.code === "invalid_output"
        ? "invalid_model_output"
        : "gateway_error");
    }

    modelRequests += 1;
    tokens += completion.usage.totalTokens;
    promptTokensConsumed += completion.usage.promptTokens;
    completionTokens += completion.usage.completionTokens;
    reasoningTokens += completion.usage.reasoningTokens;
    cachedTokens += completion.usage.cachedTokens;
    costUsd += effectiveCost(completion, input);
    requestIds.push(completion.id);
    resolvedModels.add(completion.resolvedModel);
    if (completion.provider) providers.add(completion.provider);
    record({ kind: "model_response", requestId: completion.id, code: completion.finishReason });

    if (tokens > input.limits.maxTokens || costUsd > input.limits.maxCostUsd) {
      return finish("budget_exhausted");
    }
    if (completion.toolCalls.length === 0) {
      const parsedFinal = supervisedAgentFinalOutputSchema.safeParse(completion.output);
      return parsedFinal.success
        ? finish("completed", { final: parsedFinal.data })
        : finish("invalid_model_output");
    }

    messages.push({ role: "assistant", content: completion.content, toolCalls: completion.toolCalls });
    for (const call of completion.toolCalls) {
      if (signal.aborted) return finish(context.signal.aborted ? "cancelled" : "timed_out");
      if (elapsed() >= input.limits.maxElapsedMs) return finish("timed_out");
      if (toolTurns >= input.limits.maxToolTurns) return finish("tool_limit");
      const signature = stableHash(stableJson({ name: call.name, arguments: call.arguments }));
      const repetition = (repeatedCalls.get(signature) ?? 0) + 1;
      repeatedCalls.set(signature, repetition);
      if (repetition > 2) return finish("repeated_tool_call");
      toolTurns += 1;

      let result: AgentToolDispatchResult;
      try {
        activePolicy.evaluatedAt = now().toISOString();
        result = await dispatchAgentToolCall(
          call, executor, executionContext, activePolicy, testRequests, input.privacy
        );
      } catch {
        result = { status: "error", code: "tool_error", message: "Tool execution failed safely." };
      }
      const safeArguments = sanitizeAgentEvidence(call.arguments);
      const safeResult = sanitizeAgentEvidence(result);
      record({
        kind: "tool_result",
        toolCallId: call.id,
        toolName: call.name,
        arguments: safeArguments,
        result: safeResult,
        code: result.status,
      });
      if (signal.aborted) return finish(context.signal.aborted ? "cancelled" : "timed_out");
      if (elapsed() >= input.limits.maxElapsedMs) return finish("timed_out");
      if (result.status === "confirmation_required") {
        return finish("approval_required", {
          confirmation: { confirmationId: result.confirmationId, reason: result.message },
        });
      }
      if (result.status === "error" && [
        "backend_scope", "endpoint_scope", "method_scope", "test_scope", "suite_scope",
        "run_scope", "request_budget", "production_target", "destructive_target", "prohibited_draft",
      ].includes(result.code)) return finish("policy_blocked");
      if (result.status === "ok") {
        testRequests += result.requestsConsumed;
        if (result.runSummary) {
          deterministicRuns.push(result.runSummary);
          if (!activePolicy.allowedRuns.some((run) => run.runId === result.runSummary?.runId)) {
            activePolicy.allowedRuns.push({ runId: result.runSummary.runId, caseResultIds: [] });
          }
        }
        if (result.runEvidence) {
          const run = activePolicy.allowedRuns.find(
            (item) => item.runId === result.runEvidence?.runId
          );
          if (run) run.caseResultIds = [...result.runEvidence.caseResultIds];
        }
      }
      messages.push({ role: "tool", toolCallId: call.id, name: call.name, content: JSON.stringify(safeResult) });
    }
  }
}
