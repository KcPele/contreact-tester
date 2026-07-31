import { defaultFailureReason, type AiFailureReason } from "./failure-reasons";

export type AiGatewayErrorCode =
  | "configuration_error"
  | "model_unavailable"
  | "provider_error"
  | "rate_limited"
  | "budget_exceeded"
  | "invalid_output"
  | "policy_blocked"
  | "approval_required"
  | "cancelled"
  | "timed_out"
  | "network_error";

/**
 * Reasons travel on the error itself so every throw site can say what to
 * change, and every handler can forward it without knowing the call site.
 */
export type SafeAiGatewayError = {
  name: "AiGatewayError";
  code: AiGatewayErrorCode;
  message: string;
  status?: number;
  requestId?: string;
  retryAfterMs?: number;
  retryable: boolean;
  reasons?: AiFailureReason[];
};

export class AiGatewayError extends Error {
  readonly code: AiGatewayErrorCode;
  readonly status?: number;
  readonly requestId?: string;
  readonly retryAfterMs?: number;
  readonly retryable: boolean;
  /** Closed-vocabulary reasons. Never provider text. */
  readonly reasons: readonly AiFailureReason[];

  constructor(options: {
    code: AiGatewayErrorCode;
    message: string;
    status?: number;
    requestId?: string;
    retryAfterMs?: number;
    retryable?: boolean;
    reasons?: readonly AiFailureReason[];
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "AiGatewayError";
    this.code = options.code;
    this.status = options.status;
    this.requestId = options.requestId;
    this.retryAfterMs = options.retryAfterMs;
    this.retryable = options.retryable ?? false;
    // An explicit reason always wins; the code's default only fills the gap so
    // a caller is never left with a category and no explanation.
    const fallback = defaultFailureReason(options.code);
    this.reasons = options.reasons?.length
      ? [...new Set(options.reasons)]
      : fallback
        ? [fallback]
        : [];
  }

  toSafeJSON(): SafeAiGatewayError {
    return {
      name: "AiGatewayError",
      code: this.code,
      message: this.message,
      status: this.status,
      requestId: this.requestId,
      retryAfterMs: this.retryAfterMs,
      retryable: this.retryable,
      ...(this.reasons.length > 0 ? { reasons: [...this.reasons] } : {}),
    };
  }
}
