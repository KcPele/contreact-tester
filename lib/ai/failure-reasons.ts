import type { AiGatewayErrorCode } from "./errors";
import type { AiModelDisabledReasonCode } from "./model-policy";

/**
 * Why an AI request failed, in terms the caller can act on.
 *
 * The gateway's error *code* says which category failed; it does not say what
 * to change. `model_unavailable` covered both "that model does not exist" and
 * "no endpoint for that model supports structured output" — two problems with
 * completely different fixes, and telling them apart cost a full debugging
 * session on 2026-07-29.
 *
 * Reasons are a closed vocabulary derived from our own policy decisions, never
 * from provider text. A provider message can name internal endpoints, quota
 * details, or prompt content, so nothing from upstream is ever forwarded.
 */

export const AI_FAILURE_REASONS = [
  "structured_output_required",
  "tools_required",
  "model_not_listed",
  "model_denied",
  "author_denied",
  "model_deprecated",
  "context_too_small",
  "output_too_small",
  "pricing_unknown",
  "price_too_high",
  "request_budget_exceeded",
  "provider_credit_exhausted",
  "provider_privacy_policy",
  "not_configured",
  "output_schema_rejected",
  "cancelled_by_caller",
  "deadline_exceeded",
  "upstream_unavailable",
] as const;

export type AiFailureReason = (typeof AI_FAILURE_REASONS)[number];

/** One sentence, and where possible the action that resolves it. */
export const AI_FAILURE_REASON_MESSAGES: Record<AiFailureReason, string> = {
  structured_output_required:
    "The model has no endpoint that supports strict structured output, which this task requires. Choose a model that lists structured outputs.",
  tools_required:
    "The model does not support tool calling, which supervised agent runs require.",
  model_not_listed:
    "The configured model is not in the provider's catalogue. Check AI_DEFAULT_MODEL for a typo or a retired model id.",
  model_denied: "The configured model is denied by policy.",
  author_denied: "The model's author is denied by policy.",
  model_deprecated: "The configured model is deprecated or has been retired.",
  context_too_small:
    "The model's context window is smaller than this prompt plus its reserved output.",
  output_too_small: "The model's output limit is below what this task reserves.",
  pricing_unknown:
    "The provider did not report pricing for this model, so the spend limit cannot be enforced.",
  price_too_high: "The model's price exceeds the configured ceiling.",
  request_budget_exceeded:
    "The request would exceed its token or spend budget before being sent.",
  provider_credit_exhausted:
    "The AI provider rejected the request for lack of credit on the configured account.",
  provider_privacy_policy:
    "No provider endpoint satisfies the configured privacy policy — zero data retention and no training on prompts.",
  not_configured: "AI is not configured on this server.",
  output_schema_rejected:
    "The model returned output that does not match the required schema.",
  cancelled_by_caller: "The request was cancelled.",
  deadline_exceeded: "The request exceeded its time limit.",
  upstream_unavailable: "The AI provider could not be reached or returned an error.",
};

/**
 * Policy reason codes map onto caller-facing reasons. The policy vocabulary is
 * about a model's properties; this one is about what the caller should do.
 */
const POLICY_REASONS: Record<AiModelDisabledReasonCode, AiFailureReason> = {
  model_not_allowed: "model_not_listed",
  model_denied: "model_denied",
  author_not_allowed: "author_denied",
  author_denied: "author_denied",
  deprecated: "model_deprecated",
  text_output_required: "structured_output_required",
  structured_output_required: "structured_output_required",
  tools_required: "tools_required",
  context_too_small: "context_too_small",
  output_too_small: "output_too_small",
  pricing_unknown: "pricing_unknown",
  prompt_price_too_high: "price_too_high",
  completion_price_too_high: "price_too_high",
};

export function failureReasonForPolicy(
  code: AiModelDisabledReasonCode
): AiFailureReason {
  return POLICY_REASONS[code];
}

/**
 * The fallback when nothing more specific was recorded. It never invents
 * detail: an unmapped code produces the category's own generic reason.
 */
const REASONS_BY_CODE: Partial<Record<AiGatewayErrorCode, AiFailureReason>> = {
  configuration_error: "not_configured",
  budget_exceeded: "request_budget_exceeded",
  invalid_output: "output_schema_rejected",
  // `policy_blocked` covers both our own contract validation and a provider
  // privacy rejection. Guessing between them would be worse than saying
  // nothing, so it has no default and each throw site states its own.
  cancelled: "cancelled_by_caller",
  timed_out: "deadline_exceeded",
  network_error: "upstream_unavailable",
  provider_error: "upstream_unavailable",
};

export function defaultFailureReason(
  code: AiGatewayErrorCode
): AiFailureReason | undefined {
  return REASONS_BY_CODE[code];
}

export function isAiFailureReason(value: unknown): value is AiFailureReason {
  return (
    typeof value === "string" &&
    (AI_FAILURE_REASONS as readonly string[]).includes(value)
  );
}

export function describeAiFailure(
  reasons: readonly AiFailureReason[]
): string | undefined {
  const unique = [...new Set(reasons)];
  if (unique.length === 0) return undefined;
  return unique.map((reason) => AI_FAILURE_REASON_MESSAGES[reason]).join(" ");
}
