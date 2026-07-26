import "server-only";

import { AiGatewayError } from "@/lib/ai/errors";
import type { AiModelGateway } from "@/lib/ai/gateway";
import { evaluateModelPolicy } from "@/lib/ai/model-policy";
import type { NormalizedAiModel } from "@/lib/ai/types";
import {
  supervisedAgentRequestSchema,
  type SupervisedAgentRequest,
} from "@/lib/ai/schemas/supervised-agent-request";
import { selectSupervisedAgentModel, type SupervisedAgentServerConfig } from "./agent-config";
import { runSupervisedAgentLoop, type SupervisedAgentLoopResult } from "./agent-loop";
import type { SupervisedAgentPolicy } from "./agent-policy";
import type { SupervisedAgentToolExecutor } from "./agent-tool-types";
import { stableHash, stableJson } from "@/lib/swagger/hash";

export type SupervisedAgentServiceContext = {
  signal: AbortSignal;
  teamId: string;
  userId: string;
  policy: SupervisedAgentPolicy;
};

export async function runSupervisedAgent(
  value: unknown,
  gateway: AiModelGateway,
  executor: SupervisedAgentToolExecutor,
  config: SupervisedAgentServerConfig,
  context: SupervisedAgentServiceContext
): Promise<SupervisedAgentLoopResult> {
  const startedAt = Date.now();
  const parsed = supervisedAgentRequestSchema.safeParse(value);
  if (!parsed.success) {
    throw new AiGatewayError({
      code: "policy_blocked",
      message: "Supervised agent request violates the network contract.",
    });
  }
  const request: SupervisedAgentRequest = parsed.data;
  if (request.backendId !== context.policy.backendId) {
    throw new AiGatewayError({ code: "policy_blocked", message: "Backend scope mismatch." });
  }
  const model = selectSupervisedAgentModel(request.model, config);
  const fallbackModels = config.fallbackModels.filter((item) => item !== model);
  const catalogueTimeout = AbortSignal.timeout(request.limits.maxElapsedMs);
  const catalogueSignal = AbortSignal.any([context.signal, catalogueTimeout]);
  let models: NormalizedAiModel[];
  try {
    models = await gateway.listModels({
      signal: catalogueSignal,
      timeoutMs: Math.min(request.limits.maxElapsedMs, 10_000),
    });
  } catch (error) {
    if (catalogueTimeout.aborted && !context.signal.aborted) {
      throw new AiGatewayError({ code: "timed_out", message: "Supervised agent timed out." });
    }
    throw error;
  }
  const selectedIds = [model, ...fallbackModels];
  const selected = models.filter((item) => selectedIds.includes(item.id));
  const decision = evaluateModelPolicy(selected, "agent", {
    allowedModelIds: config.allowedModels,
    minContextLength: request.limits.maxTokens,
    minOutputTokens: request.limits.maxOutputTokens,
    maxPromptUsdPerMillionTokens: config.provider.maxPromptUsdPerMillionTokens,
    maxCompletionUsdPerMillionTokens: config.provider.maxCompletionUsdPerMillionTokens,
  });
  if (selected.length !== selectedIds.length || decision.eligible.length !== selectedIds.length) {
    throw new AiGatewayError({
      code: "model_unavailable",
      message: "Configured agent model is unavailable or lacks required capabilities.",
    });
  }

  const remainingMs = request.limits.maxElapsedMs - (Date.now() - startedAt);
  if (remainingMs < 1) {
    throw new AiGatewayError({ code: "timed_out", message: "Supervised agent timed out." });
  }
  return runSupervisedAgentLoop({
    model,
    fallbackModels,
    objective: request.objective,
    provider: config.provider,
    privacy: config.privacy,
    policy: {
      ...context.policy,
      approvalScope: `agent-scope-${stableHash(`${context.teamId}:${context.userId}`)}`,
      maxRequests: Math.min(context.policy.maxRequests, request.limits.maxTestRequests),
    },
    limits: {
      maxModelRequests: request.limits.maxModelRequests,
      maxToolTurns: request.limits.maxToolTurns,
      maxTokens: request.limits.maxTokens,
      maxCostUsd: request.limits.maxCostUsd,
      maxElapsedMs: remainingMs,
      maxOutputTokens: request.limits.maxOutputTokens,
    },
    userId: context.userId,
    modelPolicyHash: stableHash(stableJson(selected.map((item) => ({
      id: item.id,
      capabilities: item.capabilities,
      contextLength: item.contextLength,
      maxOutputTokens: item.maxOutputTokens,
      pricing: item.pricing,
    })) )),
  }, gateway, executor, context);
}
