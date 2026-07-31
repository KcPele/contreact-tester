import {
  AiGatewayError,
  type AiGatewayErrorCode,
} from "../errors";
import type { AiFailureReason } from "../failure-reasons";
import {
  openRouterEmbeddedErrorSchema,
  openRouterErrorResponseSchema,
} from "./schemas";

const ERROR_MESSAGES: Record<AiGatewayErrorCode, string> = {
  configuration_error: "OpenRouter is not configured or rejected its credentials.",
  model_unavailable: "The selected AI model is unavailable.",
  provider_error: "The AI provider could not complete the request.",
  rate_limited: "The AI request was rate limited.",
  budget_exceeded: "The AI request exceeded its available budget.",
  invalid_output: "The AI provider returned invalid structured output.",
  policy_blocked: "The AI request was blocked by provider or privacy policy.",
  approval_required: "The AI request requires approval.",
  cancelled: "The AI request was cancelled.",
  timed_out: "The AI request timed out.",
  network_error: "The AI provider could not be reached.",
};

function codeForStatus(status: number): AiGatewayErrorCode {
  if (status === 401) return "configuration_error";
  if (status === 402) return "budget_exceeded";
  if (status === 403) return "policy_blocked";
  if (status === 404) return "model_unavailable";
  if (status === 408 || status === 504) return "timed_out";
  if (status === 422) return "invalid_output";
  if (status === 429) return "rate_limited";
  return "provider_error";
}

/**
 * A provider status maps to one reason only where the mapping is unambiguous.
 * A 403 with our privacy routing set means no endpoint satisfied it; a 402 is
 * the account, not this request's budget.
 */
function upstreamReasons(status: number): AiFailureReason[] {
  if (status === 403) return ["provider_privacy_policy"];
  if (status === 402) return ["provider_credit_exhausted"];
  if (status === 404) return ["model_not_listed"];
  return [];
}

function retryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1_000, 3_600_000);
  }
  const date = Date.parse(value);
  if (Number.isNaN(date)) return undefined;
  return Math.min(Math.max(date - Date.now(), 0), 3_600_000);
}

export function mapOpenRouterHttpError(options: {
  status: number;
  headers: Headers;
  body: unknown;
}): AiGatewayError {
  // Parse the documented envelope to reject unexpected network data. Its raw
  // message and metadata are intentionally not retained or serialized.
  openRouterErrorResponseSchema.safeParse(options.body);
  const code = codeForStatus(options.status);
  return new AiGatewayError({
    code,
    message: ERROR_MESSAGES[code],
    reasons: upstreamReasons(options.status),
    status: options.status,
    requestId:
      options.headers.get("x-request-id") ??
      options.headers.get("x-openrouter-request-id") ??
      undefined,
    retryAfterMs: retryAfterMs(options.headers.get("retry-after")),
    retryable:
      code === "rate_limited" ||
      code === "provider_error" ||
      code === "timed_out",
  });
}

export function mapOpenRouterTransportError(options: {
  error: unknown;
  cancelled: boolean;
  timedOut: boolean;
}): AiGatewayError {
  const code: AiGatewayErrorCode = options.cancelled
    ? "cancelled"
    : options.timedOut
      ? "timed_out"
      : "network_error";
  return new AiGatewayError({
    code,
    message: ERROR_MESSAGES[code],
    retryable: code === "timed_out" || code === "network_error",
    cause: options.error,
  });
}

export function mapOpenRouterEmbeddedError(value: unknown): AiGatewayError {
  const parsed = openRouterEmbeddedErrorSchema.safeParse(value);
  const errorType = parsed.success ? parsed.data.metadata?.error_type : undefined;
  let code: AiGatewayErrorCode = "provider_error";
  if (errorType === "rate_limit_exceeded") code = "rate_limited";
  else if (errorType === "authentication") code = "configuration_error";
  else if (errorType === "permission_denied") code = "policy_blocked";
  else if (errorType === "payment_required") code = "budget_exceeded";
  else if (errorType === "token_limit_exceeded") code = "budget_exceeded";
  else if (errorType === "timeout") code = "timed_out";
  else if (errorType === "content_policy_violation") code = "policy_blocked";

  return new AiGatewayError({
    code,
    message: ERROR_MESSAGES[code],
    retryable: code === "rate_limited" || code === "provider_error" || code === "timed_out",
  });
}

export function invalidOpenRouterOutput(cause?: unknown): AiGatewayError {
  return new AiGatewayError({
    code: "invalid_output",
    message: ERROR_MESSAGES.invalid_output,
    cause,
  });
}
