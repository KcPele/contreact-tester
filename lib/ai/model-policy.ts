import type { NormalizedAiModel } from "./types";

export type AiModelTask = "generation" | "agent";

export type AiModelPolicy = {
  allowedModelIds?: string[];
  deniedModelIds?: string[];
  allowedAuthors?: string[];
  deniedAuthors?: string[];
  minContextLength?: number;
  minOutputTokens?: number;
  maxPromptUsdPerMillionTokens?: number;
  maxCompletionUsdPerMillionTokens?: number;
};

export type AiModelDisabledReasonCode =
  | "model_not_allowed"
  | "model_denied"
  | "author_not_allowed"
  | "author_denied"
  | "deprecated"
  | "text_output_required"
  | "structured_output_required"
  | "tools_required"
  | "context_too_small"
  | "output_too_small"
  | "pricing_unknown"
  | "prompt_price_too_high"
  | "completion_price_too_high";

export type AiModelDisabledReason = {
  code: AiModelDisabledReasonCode;
  message: string;
};

export type AiModelPolicyResult = {
  eligible: NormalizedAiModel[];
  disabled: Array<{
    model: NormalizedAiModel;
    reasons: AiModelDisabledReason[];
  }>;
};

function reason(
  code: AiModelDisabledReasonCode,
  message: string
): AiModelDisabledReason {
  return { code, message };
}

function priceRank(model: NormalizedAiModel): number {
  const { promptUsdPerMillionTokens, completionUsdPerMillionTokens } = model.pricing;
  if (promptUsdPerMillionTokens === null || completionUsdPerMillionTokens === null) {
    return Number.POSITIVE_INFINITY;
  }
  return promptUsdPerMillionTokens + completionUsdPerMillionTokens;
}

function disabledReasons(
  model: NormalizedAiModel,
  task: AiModelTask,
  policy: AiModelPolicy
): AiModelDisabledReason[] {
  const reasons: AiModelDisabledReason[] = [];
  if (policy.allowedModelIds && !policy.allowedModelIds.includes(model.id)) {
    reasons.push(reason("model_not_allowed", "Model is outside the organization allowlist."));
  }
  if (policy.deniedModelIds?.includes(model.id)) {
    reasons.push(reason("model_denied", "Model is denied by organization policy."));
  }
  if (policy.allowedAuthors && !policy.allowedAuthors.includes(model.authorId)) {
    reasons.push(reason("author_not_allowed", "Model author is outside the organization allowlist."));
  }
  if (policy.deniedAuthors?.includes(model.authorId)) {
    reasons.push(reason("author_denied", "Model author is denied by organization policy."));
  }
  if (model.deprecated) {
    reasons.push(reason("deprecated", "Model is deprecated or expired."));
  }
  if (!model.capabilities.textOutput) {
    reasons.push(reason("text_output_required", "Task requires text output."));
  }
  if (!model.capabilities.structuredOutput) {
    reasons.push(
      reason("structured_output_required", "Task requires strict structured output support.")
    );
  }
  if (task === "agent" && !model.capabilities.tools) {
    reasons.push(reason("tools_required", "Agent runs require tool calling support."));
  }
  if (
    policy.minContextLength !== undefined &&
    model.contextLength < policy.minContextLength
  ) {
    reasons.push(reason("context_too_small", "Model context window is below the required minimum."));
  }
  if (
    policy.minOutputTokens !== undefined &&
    (model.maxOutputTokens ?? 0) < policy.minOutputTokens
  ) {
    reasons.push(reason("output_too_small", "Model output limit is below the required minimum."));
  }

  const promptPrice = model.pricing.promptUsdPerMillionTokens;
  const completionPrice = model.pricing.completionUsdPerMillionTokens;
  if (
    (policy.maxPromptUsdPerMillionTokens !== undefined && promptPrice === null) ||
    (policy.maxCompletionUsdPerMillionTokens !== undefined && completionPrice === null)
  ) {
    reasons.push(reason("pricing_unknown", "Model pricing is unavailable for policy enforcement."));
  } else {
    if (
      policy.maxPromptUsdPerMillionTokens !== undefined &&
      promptPrice !== null &&
      promptPrice > policy.maxPromptUsdPerMillionTokens
    ) {
      reasons.push(reason("prompt_price_too_high", "Prompt price exceeds the configured maximum."));
    }
    if (
      policy.maxCompletionUsdPerMillionTokens !== undefined &&
      completionPrice !== null &&
      completionPrice > policy.maxCompletionUsdPerMillionTokens
    ) {
      reasons.push(
        reason("completion_price_too_high", "Completion price exceeds the configured maximum.")
      );
    }
  }
  return reasons;
}

export function evaluateModelPolicy(
  models: readonly NormalizedAiModel[],
  task: AiModelTask,
  policy: AiModelPolicy
): AiModelPolicyResult {
  const eligible: NormalizedAiModel[] = [];
  const disabled: AiModelPolicyResult["disabled"] = [];

  for (const model of models) {
    const reasons = disabledReasons(model, task, policy);
    if (reasons.length === 0) eligible.push(model);
    else disabled.push({ model, reasons });
  }

  eligible.sort(
    (left, right) =>
      priceRank(left) - priceRank(right) ||
      right.contextLength - left.contextLength ||
      left.id.localeCompare(right.id)
  );
  disabled.sort((left, right) => left.model.id.localeCompare(right.model.id));
  return { eligible, disabled };
}
