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

export type SafeAiGatewayError = {
  name: "AiGatewayError";
  code: AiGatewayErrorCode;
  message: string;
  status?: number;
  requestId?: string;
  retryAfterMs?: number;
  retryable: boolean;
};

export class AiGatewayError extends Error {
  readonly code: AiGatewayErrorCode;
  readonly status?: number;
  readonly requestId?: string;
  readonly retryAfterMs?: number;
  readonly retryable: boolean;

  constructor(options: {
    code: AiGatewayErrorCode;
    message: string;
    status?: number;
    requestId?: string;
    retryAfterMs?: number;
    retryable?: boolean;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "AiGatewayError";
    this.code = options.code;
    this.status = options.status;
    this.requestId = options.requestId;
    this.retryAfterMs = options.retryAfterMs;
    this.retryable = options.retryable ?? false;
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
    };
  }
}
