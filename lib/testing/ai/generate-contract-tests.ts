import "server-only";

import { checkAiBudget } from "@/lib/ai/budgets";
import { AiGatewayError } from "@/lib/ai/errors";
import { failureReasonForPolicy } from "@/lib/ai/failure-reasons";
import type { AiModelGateway } from "@/lib/ai/gateway";
import { evaluateModelPolicy } from "@/lib/ai/model-policy";
import {
  buildContractDraftPrompt,
  CONTRACT_DRAFT_PROMPT_NAME,
  CONTRACT_DRAFT_PROMPT_VERSION,
} from "@/lib/ai/prompts/generate-contract-tests-v1";
import {
  AI_CONTRACT_DRAFT_OUTPUT_JSON_SCHEMA,
  aiContractDraftOutputSchema,
  parseAiContractDraftOutput,
  type AiContractDraftOutput,
} from "@/lib/ai/schemas/contract-drafts";
import type { AiCompletionResult, NormalizedAiModel } from "@/lib/ai/types";
import { stableHash, stableJson } from "@/lib/swagger/hash";
import { contractDraftScope, type ContractOperationInput } from "./contract-operation";
import { convertAiContractDrafts } from "./contract-draft-adapter";
import type { AiContractDraftGeneration } from "./contract-draft-types";

/**
 * Contract drafting.
 *
 * Structurally the same as HTTP drafting — same policy check, same budget
 * enforcement, same review gate, same provenance — because the trustworthiness
 * of a draft comes from those, not from the target being an API or a chain.
 *
 * The differences are all narrowings: only view and pure functions are
 * described, only read-only cases may be proposed, and the output is validated
 * against the ABI it was given rather than accepted on shape alone.
 */

const CONTRACT_DRAFT_GENERATOR_NAME = "contract-tester-ai-contract-draft-adapter";
const CONTRACT_DRAFT_GENERATOR_VERSION = "1.0.0";

export type GenerateContractDraftsRequest = {
  model: string;
  fallbackModels: string[];
  operation: ContractOperationInput;
  goals: string[];
  limits: {
    maxCases: number;
    maxAssertionsPerCase: number;
    maxOutputTokens: number;
    maxTotalTokens: number;
    maxCostUsd: number;
    timeoutMs: number;
  };
  provider: {
    allowFallbacks: boolean;
    maxPromptUsdPerMillionTokens: number;
    maxCompletionUsdPerMillionTokens: number;
  };
  privacy: {
    dataCollection: "deny";
    zeroDataRetention: boolean;
    shareRequestBodies: boolean;
    shareResponseBodies: boolean;
  };
};

export type GenerateContractDraftsContext = {
  now?: () => Date;
  userId?: string;
  signal?: AbortSignal;
};

function projectedCostUsd(
  promptTokens: number,
  completionTokens: number,
  request: GenerateContractDraftsRequest
): number {
  return (
    (promptTokens * request.provider.maxPromptUsdPerMillionTokens +
      completionTokens * request.provider.maxCompletionUsdPerMillionTokens) /
    1_000_000
  );
}

function enforceBudget(
  request: GenerateContractDraftsRequest,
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
  if (!decision.allowed) {
    throw new AiGatewayError({
      code: "budget_exceeded",
      message: "The contract draft request exceeds its configured budget.",
    });
  }
}

export async function generateAiContractDrafts(
  request: GenerateContractDraftsRequest,
  gateway: AiModelGateway,
  context: GenerateContractDraftsContext = {}
): Promise<AiContractDraftGeneration> {
  const startedAt = Date.now();
  if (request.operation.functions.length === 0) {
    throw new AiGatewayError({
      code: "policy_blocked",
      message:
        "This ABI declares no view or pure functions, so there is nothing a read-only draft could call.",
    });
  }

  const scope = contractDraftScope(request.operation);
  const prompt = buildContractDraftPrompt({
    operation: request.operation,
    goals: request.goals,
    limits: {
      maxCases: request.limits.maxCases,
      maxAssertionsPerCase: request.limits.maxAssertionsPerCase,
    },
    draftConstraints: scope,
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
    if (timeoutSignal.aborted && !context.signal?.aborted) {
      throw new AiGatewayError({
        code: "timed_out",
        message: "The contract draft request timed out.",
        cause: error,
      });
    }
    throw error;
  }

  const requestedModels = [request.model, ...request.fallbackModels];
  const selected = models.filter((model) => requestedModels.includes(model.id));
  const policy = evaluateModelPolicy(selected, "generation", {
    allowedModelIds: requestedModels,
    minContextLength: estimatedPromptTokens + request.limits.maxOutputTokens,
    minOutputTokens: request.limits.maxOutputTokens,
    maxPromptUsdPerMillionTokens: request.provider.maxPromptUsdPerMillionTokens,
    maxCompletionUsdPerMillionTokens: request.provider.maxCompletionUsdPerMillionTokens,
  });
  if (
    selected.length !== requestedModels.length ||
    policy.eligible.length !== requestedModels.length
  ) {
    const missing = requestedModels.filter(
      (id) => !selected.some((model) => model.id === id)
    );
    throw new AiGatewayError({
      code: "model_unavailable",
      message: "A requested AI model is unavailable or incompatible with contract drafting.",
      reasons: [
        ...(missing.length > 0 ? (["model_not_listed"] as const) : []),
        ...policy.disabled.flatMap((entry) =>
          entry.reasons.map((item) => failureReasonForPolicy(item.code))
        ),
      ],
    });
  }

  let completion: AiCompletionResult<AiContractDraftOutput>;
  try {
    completion = await gateway.complete({
      model: request.model,
      fallbackModels: request.fallbackModels,
      messages: prompt.messages,
      output: {
        name: "contract_test_drafts_v1",
        schema: AI_CONTRACT_DRAFT_OUTPUT_JSON_SCHEMA,
        parse: (output) => aiContractDraftOutputSchema.parse(output),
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
    if (timeoutSignal.aborted && !context.signal?.aborted) {
      throw new AiGatewayError({
        code: "timed_out",
        message: "The contract draft request timed out.",
        cause: error,
      });
    }
    throw error;
  }

  if (!completion.output) {
    throw new AiGatewayError({
      code: "invalid_output",
      message: "The AI provider returned no contract drafts.",
    });
  }

  // Shape validity is not enough: a well-formed case naming a function this
  // ABI does not declare is a fabrication, and is rejected rather than trimmed.
  const validated = parseAiContractDraftOutput(completion.output, scope);
  if (!validated.ok) {
    throw new AiGatewayError({
      code: "invalid_output",
      message: validated.reason,
      reasons: ["output_schema_rejected"],
    });
  }

  const costSource =
    completion.cost.reportedUsd !== undefined
      ? ("reported" as const)
      : completion.cost.upstreamInferenceUsd !== undefined
        ? ("upstream" as const)
        : ("estimated" as const);
  const effectiveCostUsd =
    completion.cost.reportedUsd ??
    completion.cost.upstreamInferenceUsd ??
    projectedCostUsd(
      completion.usage.promptTokens,
      completion.usage.completionTokens,
      request
    );
  enforceBudget(request, {
    requests: 1,
    tokens: completion.usage.totalTokens,
    costUsd: effectiveCostUsd,
    elapsedMs: Date.now() - startedAt,
  });

  const generatedAt = (context.now ?? (() => new Date()))().toISOString();
  const converted = convertAiContractDrafts(validated.output, {
    contractId: request.operation.contractId,
    maxCases: request.limits.maxCases,
    maxAssertionsPerCase: request.limits.maxAssertionsPerCase,
    promptName: CONTRACT_DRAFT_PROMPT_NAME,
    promptVersion: CONTRACT_DRAFT_PROMPT_VERSION,
    generatorName: CONTRACT_DRAFT_GENERATOR_NAME,
    generatorVersion: CONTRACT_DRAFT_GENERATOR_VERSION,
    timestamp: generatedAt,
  });

  return {
    draftOnly: true,
    requiresReview: true,
    drafts: converted.drafts,
    coverageNotes: converted.coverageNotes,
    warnings: converted.warnings,
    provenance: {
      requestedModel: request.model,
      resolvedModel: completion.resolvedModel,
      provider: completion.provider ?? "unknown",
      promptName: CONTRACT_DRAFT_PROMPT_NAME,
      promptVersion: CONTRACT_DRAFT_PROMPT_VERSION,
      promptHash: prompt.hash,
      inputHash: stableHash(stableJson({ operation: request.operation, goals: request.goals })),
      // An ABI is public and value-free, so no redaction pass runs over it.
      redactionPolicyVersion: "contract-abi-public-1",
      requestId: completion.id,
      usage: completion.usage,
      cost: completion.cost,
      effectiveCostUsd,
      costSource,
      generatedAt,
    },
  };
}
