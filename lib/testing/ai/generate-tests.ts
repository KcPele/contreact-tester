import "server-only";

import { checkAiBudget } from "@/lib/ai/budgets";
import { AiGatewayError } from "@/lib/ai/errors";
import { failureReasonForPolicy } from "@/lib/ai/failure-reasons";
import type { AiModelGateway } from "@/lib/ai/gateway";
import type { AiCompletionResult, NormalizedAiModel } from "@/lib/ai/types";
import { evaluateModelPolicy } from "@/lib/ai/model-policy";
import {
  buildTestDraftPrompt,
  TEST_DRAFT_PROMPT_NAME,
  TEST_DRAFT_PROMPT_VERSION,
} from "@/lib/ai/prompts/generate-tests-v1";
import { sanitizeOperationForAi } from "@/lib/ai/redaction";
import {
  generateTestDraftRequestSchema,
  type GenerateTestDraftRequest,
} from "@/lib/ai/schemas/generate-test-request";
import {
  AI_TEST_DRAFT_OUTPUT_JSON_SCHEMA,
  aiTestDraftOutputSchema,
  type AiTestDraftOutput,
} from "@/lib/ai/schemas/test-drafts";
import { stableHash, stableJson } from "@/lib/swagger/hash";
import { convertAiTestDrafts, deriveDraftEvidence } from "./draft-adapter";
import type { AiTestDraftGeneration } from "./types";

const TEST_DRAFT_GENERATOR_NAME = "contract-tester-ai-draft-adapter";
const TEST_DRAFT_GENERATOR_VERSION = "1.0.0";

export type GenerateAiTestDraftsContext = {
  now?: () => Date;
  userId?: string;
  signal?: AbortSignal;
};

function mapDeadlineError(
  error: unknown,
  timeoutSignal: AbortSignal,
  callerSignal?: AbortSignal
): never {
  if (
    timeoutSignal.aborted &&
    !callerSignal?.aborted &&
    error instanceof AiGatewayError &&
    error.code === "cancelled"
  ) {
    throw new AiGatewayError({
      code: "timed_out",
      message: "The AI draft request timed out.",
      cause: error,
    });
  }
  throw error;
}

function budgetExceeded(): never {
  throw new AiGatewayError({
    code: "budget_exceeded",
    message: "The AI draft request exceeds its configured budget.",
  });
}

function projectedCostUsd(
  promptTokens: number,
  completionTokens: number,
  request: GenerateTestDraftRequest
): number {
  return (
    promptTokens * request.provider.maxPromptUsdPerMillionTokens +
    completionTokens * request.provider.maxCompletionUsdPerMillionTokens
  ) / 1_000_000;
}

function enforceBudget(
  request: GenerateTestDraftRequest,
  usage: { requests: number; tokens: number; costUsd: number; elapsedMs: number }
) {
  const decision = checkAiBudget(
    {
      maxRequests: 1,
      maxTokens: request.limits.maxTotalTokens,
      maxCostUsd: request.limits.maxCostUsd,
      maxElapsedMs: request.limits.timeoutMs,
    },
    { requests: 0, tokens: 0, costUsd: 0, elapsedMs: 0 },
    usage
  );
  if (!decision.allowed) budgetExceeded();
}

function validateRequest(value: unknown): GenerateTestDraftRequest {
  const parsed = generateTestDraftRequestSchema.safeParse(value);
  if (!parsed.success) {
    throw new AiGatewayError({
      code: "policy_blocked",
      message: "The AI draft request violates the generation contract.",
      cause: parsed.error,
    });
  }
  return parsed.data;
}

export async function generateAiTestDrafts(
  value: unknown,
  gateway: AiModelGateway,
  context: GenerateAiTestDraftsContext = {}
): Promise<AiTestDraftGeneration> {
  const startedAt = Date.now();
  const request = validateRequest(value);
  const sanitized = sanitizeOperationForAi(request.operation, request.privacy);
  const evidence = deriveDraftEvidence(sanitized.operation);
  const prompt = buildTestDraftPrompt({
    operation: sanitized.operation,
    goals: request.goals,
    limits: {
      maxCases: request.limits.maxCases,
      maxAssertionsPerCase: request.limits.maxAssertionsPerCase,
    },
    sanitizationWarnings: sanitized.warnings,
    draftConstraints: {
      allowedEvidenceReferences: evidence.references,
      allowedRequestVariants: [
        "default",
        ...(evidence.hasAuthentication ? ["without-auth"] : []),
        ...(evidence.hasRequiredInputs ? ["missing-required"] : []),
        ...(evidence.hasTypedInputs ? ["invalid-types"] : []),
      ],
      documentedStatusCodes: evidence.statusCodes,
      bodyPathsByStatus: evidence.bodyPathsByStatus,
    },
  });
  const estimatedPromptTokens = prompt.messages.reduce(
    (total, message) => total + new TextEncoder().encode(message.content).length,
    0
  );
  enforceBudget(request, {
    requests: 1,
    tokens: estimatedPromptTokens + request.limits.maxOutputTokens,
    costUsd: projectedCostUsd(
      estimatedPromptTokens,
      request.limits.maxOutputTokens,
      request
    ),
    elapsedMs: 0,
  });

  const timeoutSignal = AbortSignal.timeout(request.limits.timeoutMs);
  const signal = context.signal
    ? AbortSignal.any([context.signal, timeoutSignal])
    : timeoutSignal;

  let models: NormalizedAiModel[];
  try {
    models = await gateway.listModels({
      signal,
      timeoutMs: Math.min(request.limits.timeoutMs, 10_000),
    });
  } catch (error) {
    return mapDeadlineError(error, timeoutSignal, context.signal);
  }
  const requestedModels = [request.model, ...request.fallbackModels];
  const selected = models.filter((model) => requestedModels.includes(model.id));
  const policy = evaluateModelPolicy(selected, "generation", {
    allowedModelIds: requestedModels,
    minContextLength: estimatedPromptTokens + request.limits.maxOutputTokens,
    minOutputTokens: request.limits.maxOutputTokens,
    maxPromptUsdPerMillionTokens: request.provider.maxPromptUsdPerMillionTokens,
    maxCompletionUsdPerMillionTokens:
      request.provider.maxCompletionUsdPerMillionTokens,
  });
  if (
    selected.length !== requestedModels.length ||
    policy.eligible.length !== requestedModels.length
  ) {
    // Say which property disqualified the model. "Unavailable" alone covers
    // both "no such model" and "this model cannot do structured output", which
    // need completely different fixes.
    const missing = requestedModels.filter(
      (id) => !selected.some((model) => model.id === id)
    );
    throw new AiGatewayError({
      code: "model_unavailable",
      message: "A requested AI model is unavailable or incompatible with test generation.",
      reasons: [
        ...(missing.length > 0 ? (["model_not_listed"] as const) : []),
        ...policy.disabled.flatMap((entry) =>
          entry.reasons.map((item) => failureReasonForPolicy(item.code))
        ),
      ],
    });
  }

  let completion: AiCompletionResult<AiTestDraftOutput>;
  try {
    completion = await gateway.complete({
      model: request.model,
      fallbackModels: request.fallbackModels,
      messages: prompt.messages,
      output: {
        name: "api_test_drafts_v1",
        schema: AI_TEST_DRAFT_OUTPUT_JSON_SCHEMA,
        parse: (output) => aiTestDraftOutputSchema.parse(output),
      },
      provider: { ...request.provider, requireParameters: true },
      privacy: request.privacy,
      temperature: 0.2,
      maxOutputTokens: request.limits.maxOutputTokens,
      timeoutMs: request.limits.timeoutMs,
      userId: context.userId,
      signal,
    });
  } catch (error) {
    return mapDeadlineError(error, timeoutSignal, context.signal);
  }
  if (!completion.output) {
    throw new AiGatewayError({
      code: "invalid_output",
      message: "The AI provider returned no test drafts.",
    });
  }
  const estimatedCost = projectedCostUsd(
    completion.usage.promptTokens,
    completion.usage.completionTokens,
    request
  );
  const costSource = completion.cost.reportedUsd !== undefined
    ? "reported" as const
    : completion.cost.upstreamInferenceUsd !== undefined
      ? "upstream" as const
      : "estimated" as const;
  const actualCost = completion.cost.reportedUsd ??
    completion.cost.upstreamInferenceUsd ??
    estimatedCost;
  enforceBudget(request, {
    requests: 1,
    tokens: completion.usage.totalTokens,
    costUsd: actualCost,
    elapsedMs: Date.now() - startedAt,
  });

  const generatedAt = (context.now ?? (() => new Date()))().toISOString();
  const converted = convertAiTestDrafts(completion.output, {
    endpointId: request.operation.endpointId,
    maxCases: request.limits.maxCases,
    maxAssertionsPerCase: request.limits.maxAssertionsPerCase,
    promptVersion: TEST_DRAFT_PROMPT_VERSION,
    promptName: TEST_DRAFT_PROMPT_NAME,
    generatorName: TEST_DRAFT_GENERATOR_NAME,
    generatorVersion: TEST_DRAFT_GENERATOR_VERSION,
    timestamp: generatedAt,
    evidence,
  });
  return {
    draftOnly: true,
    requiresReview: true,
    drafts: converted.drafts,
    coverageNotes: converted.coverageNotes,
    warnings: [...sanitized.warnings, ...converted.warnings],
    provenance: {
      requestedModel: request.model,
      resolvedModel: completion.resolvedModel,
      provider: completion.provider ?? "unknown",
      promptName: TEST_DRAFT_PROMPT_NAME,
      promptVersion: TEST_DRAFT_PROMPT_VERSION,
      promptHash: prompt.hash,
      inputHash: stableHash(stableJson({
        operation: sanitized.operation,
        goals: request.goals,
        limits: request.limits,
      })),
      redactionPolicyVersion: "1.0.0",
      requestId: completion.id,
      usage: completion.usage,
      cost: completion.cost,
      effectiveCostUsd: actualCost,
      costSource,
      generatedAt,
    },
  };
}
