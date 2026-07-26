import "server-only";

import { checkAiBudget } from "@/lib/ai/budgets";
import { AiGatewayError } from "@/lib/ai/errors";
import type { AiModelGateway } from "@/lib/ai/gateway";
import { evaluateModelPolicy } from "@/lib/ai/model-policy";
import type {
  AiCompletionResult,
  AiMessage,
  AiStructuredOutput,
  NormalizedAiModel,
} from "@/lib/ai/types";
import { stableHash, stableJson } from "@/lib/swagger/hash";
import type { AiAnalysisConfig } from "./analysis-config";
import type { AiAnalysisProvenance } from "./analysis-types";
import { deepFreeze } from "./immutable";

export type AnalysisCompletionOptions<T> = Readonly<{
  gateway: AiModelGateway;
  config: AiAnalysisConfig;
  messages: AiMessage[];
  output: AiStructuredOutput<T>;
  promptName: string;
  promptVersion: string;
  promptHash: string;
  inputHash: string;
  redactionPolicyVersion: string;
  signal: AbortSignal;
  callerSignal: AbortSignal;
  timeoutSignal: AbortSignal;
  startedAt: number;
  teamId: string;
  userId: string;
  now?: () => Date;
}>;

export function rejectAnalysisPolicy(message: string): never {
  throw new AiGatewayError({ code: "policy_blocked", message });
}

export function safeAnalysisError(
  error: unknown,
  timeoutSignal: AbortSignal,
  callerSignal: AbortSignal
): never {
  if (timeoutSignal.aborted && !callerSignal.aborted) {
    throw new AiGatewayError({ code: "timed_out", message: "AI analysis timed out." });
  }
  if (callerSignal.aborted) {
    throw new AiGatewayError({ code: "cancelled", message: "AI analysis was cancelled." });
  }
  if (error instanceof AiGatewayError) throw error;
  throw new AiGatewayError({ code: "provider_error", message: "AI analysis could not be completed." });
}

export function validateAnalysisRequest<T>(
  value: unknown,
  schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } },
  message: string
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) rejectAnalysisPolicy(message);
  return parsed.data;
}

export function createAnalysisSignals(callerSignal: AbortSignal, timeoutMs: number) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return { timeoutSignal, signal: AbortSignal.any([callerSignal, timeoutSignal]) };
}

export async function awaitAnalysisTask<T>(task: () => Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    throw new AiGatewayError({ code: "cancelled", message: "AI analysis was cancelled." });
  }
  let rejectAbort: ((reason: AiGatewayError) => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    rejectAbort = reject;
  });
  const onAbort = () => rejectAbort?.(
    new AiGatewayError({ code: "cancelled", message: "AI analysis was cancelled." })
  );
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    return await Promise.race([task(), aborted]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

function promptSize(messages: AiMessage[]): number {
  return messages.reduce((total, message) => {
    const content = "content" in message ? message.content ?? "" : "";
    return total + new TextEncoder().encode(content).length;
  }, 0);
}

function projectedCost(
  promptTokens: number,
  completionTokens: number,
  config: AiAnalysisConfig
): number {
  return (
    promptTokens * (config.provider.maxPromptUsdPerMillionTokens ?? 0) +
    completionTokens * (config.provider.maxCompletionUsdPerMillionTokens ?? 0)
  ) / 1_000_000;
}

function enforceBudget(
  config: AiAnalysisConfig,
  requested: { tokens: number; costUsd: number; elapsedMs: number }
) {
  const decision = checkAiBudget(
    {
      maxRequests: 1,
      maxTokens: config.limits.maxTotalTokens,
      maxCostUsd: config.limits.maxCostUsd,
      maxElapsedMs: config.limits.timeoutMs,
    },
    { requests: 0, tokens: 0, costUsd: 0, elapsedMs: 0 },
    { requests: 1, ...requested }
  );
  if (!decision.allowed) {
    throw new AiGatewayError({
      code: "budget_exceeded",
      message: "AI analysis exceeds its configured request budget.",
    });
  }
}

function eligibleModels(
  catalogue: NormalizedAiModel[],
  config: AiAnalysisConfig,
  requiredTokens: number
): { selected: NormalizedAiModel[]; ids: string[] } {
  const ids = [config.defaultModel, ...config.fallbackModels]
    .filter((id, index, values) => values.indexOf(id) === index);
  const selected = catalogue.filter((model) => ids.includes(model.id));
  const decision = evaluateModelPolicy(selected, "generation", {
    allowedModelIds: config.allowedModels,
    minContextLength: requiredTokens,
    minOutputTokens: config.limits.maxOutputTokens,
    maxPromptUsdPerMillionTokens: config.provider.maxPromptUsdPerMillionTokens,
    maxCompletionUsdPerMillionTokens: config.provider.maxCompletionUsdPerMillionTokens,
  });
  if (selected.length !== ids.length || decision.eligible.length !== ids.length) {
    throw new AiGatewayError({
      code: "model_unavailable",
      message: "The server-configured analysis model is unavailable or incompatible.",
    });
  }
  return { selected, ids };
}

export async function completeAnalysis<T>(options: AnalysisCompletionOptions<T>): Promise<{
  output: T;
  provenance: AiAnalysisProvenance;
}> {
  const estimatedPromptTokens = promptSize(options.messages);
  enforceBudget(options.config, {
    tokens: estimatedPromptTokens + options.config.limits.maxOutputTokens,
    costUsd: projectedCost(
      estimatedPromptTokens,
      options.config.limits.maxOutputTokens,
      options.config
    ),
    elapsedMs: Date.now() - options.startedAt,
  });

  let catalogue: NormalizedAiModel[];
  try {
    catalogue = await awaitAnalysisTask(() => options.gateway.listModels({
      signal: options.signal,
      timeoutMs: Math.min(options.config.limits.timeoutMs, 10_000),
    }), options.signal);
  } catch (error) {
    return safeAnalysisError(error, options.timeoutSignal, options.callerSignal);
  }
  const models = eligibleModels(
    catalogue,
    options.config,
    estimatedPromptTokens + options.config.limits.maxOutputTokens
  );
  if (models.selected.some((model) => model.pricing.requestUsd === null)) {
    throw new AiGatewayError({
      code: "model_unavailable",
      message: "The configured analysis model has incomplete request pricing.",
    });
  }
  const fixedRequestCost = Math.max(
    ...models.selected.map((model) => model.pricing.requestUsd ?? 0)
  );
  enforceBudget(options.config, {
    tokens: estimatedPromptTokens + options.config.limits.maxOutputTokens,
    costUsd: projectedCost(
      estimatedPromptTokens,
      options.config.limits.maxOutputTokens,
      options.config
    ) + fixedRequestCost,
    elapsedMs: Date.now() - options.startedAt,
  });
  const modelPolicyHash = stableHash(stableJson(models.selected.map((model) => ({
    id: model.id,
    capabilities: model.capabilities,
    contextLength: model.contextLength,
    maxOutputTokens: model.maxOutputTokens,
    pricing: model.pricing,
  }))));

  let completion: AiCompletionResult<T>;
  try {
    completion = await awaitAnalysisTask(() => options.gateway.complete({
      model: options.config.defaultModel,
      fallbackModels: models.ids.slice(1),
      messages: options.messages,
      output: options.output,
      provider: { ...options.config.provider, requireParameters: true },
      privacy: options.config.privacy,
      temperature: 0.1,
      maxOutputTokens: options.config.limits.maxOutputTokens,
      timeoutMs: options.config.limits.timeoutMs,
      userId: `ai-user-${stableHash(`${options.teamId}:${options.userId}`)}`,
      signal: options.signal,
    }), options.signal);
  } catch (error) {
    return safeAnalysisError(error, options.timeoutSignal, options.callerSignal);
  }
  if (completion.output === undefined) {
    throw new AiGatewayError({ code: "invalid_output", message: "AI analysis returned no output." });
  }
  if (!models.ids.includes(completion.resolvedModel)) {
    throw new AiGatewayError({
      code: "provider_error",
      message: "AI provider resolved an unapproved analysis model.",
    });
  }
  const provider = completion.provider;
  if ((options.config.provider.allowedProviders?.length &&
      (!provider || !options.config.provider.allowedProviders.includes(provider))) ||
      (provider && options.config.provider.deniedProviders?.includes(provider))) {
    throw new AiGatewayError({
      code: "provider_error",
      message: "AI provider routing violated analysis policy.",
    });
  }
  const output = options.output.parse(completion.output);
  const estimatedCost = projectedCost(
    completion.usage.promptTokens,
    completion.usage.completionTokens,
    options.config
  ) + fixedRequestCost;
  const costSource = completion.cost.reportedUsd !== undefined
    ? "reported" as const
    : completion.cost.upstreamInferenceUsd !== undefined
      ? "upstream" as const
      : "estimated" as const;
  const effectiveCostUsd = completion.cost.reportedUsd ??
    completion.cost.upstreamInferenceUsd ?? estimatedCost;
  const durationMs = Date.now() - options.startedAt;
  enforceBudget(options.config, {
    tokens: completion.usage.totalTokens,
    costUsd: effectiveCostUsd,
    elapsedMs: durationMs,
  });
  return deepFreeze({
    output,
    provenance: {
      requestedModel: options.config.defaultModel,
      resolvedModel: completion.resolvedModel,
      provider: completion.provider ?? "unknown",
      promptName: options.promptName,
      promptVersion: options.promptVersion,
      promptHash: options.promptHash,
      inputHash: options.inputHash,
      modelPolicyHash,
      providerPolicyHash: stableHash(stableJson({
        provider: options.config.provider,
        privacy: options.config.privacy,
      })),
      redactionPolicyVersion: options.redactionPolicyVersion,
      requestId: completion.id,
      usage: completion.usage,
      cost: completion.cost,
      effectiveCostUsd,
      costSource,
      generatedAt: (options.now ?? (() => new Date()))().toISOString(),
      durationMs,
    },
  });
}
