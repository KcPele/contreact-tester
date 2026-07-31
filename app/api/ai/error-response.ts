import { NextResponse } from "next/server";
import { AiGatewayError, type AiGatewayErrorCode } from "@/lib/ai/errors";
import { describeAiFailure } from "@/lib/ai/failure-reasons";

/**
 * The one place an AI failure becomes an HTTP response.
 *
 * Every AI route previously built this itself, which is how three copies of the
 * status table drifted and how the actionable part of a failure — *why* — never
 * reached the client at all.
 *
 * What crosses the wire is a category, a closed-vocabulary reason list, and a
 * sentence built from our own strings. Provider messages never do: they can
 * name internal endpoints, account details, or echo prompt content.
 */

export const AI_STATUS_BY_ERROR: Record<AiGatewayErrorCode, number> = {
  configuration_error: 503,
  model_unavailable: 422,
  provider_error: 502,
  rate_limited: 429,
  budget_exceeded: 422,
  invalid_output: 502,
  policy_blocked: 422,
  approval_required: 409,
  cancelled: 408,
  timed_out: 504,
  network_error: 502,
};

export function aiErrorResponse(error: unknown, fallbackMessage: string) {
  const gatewayError = error instanceof AiGatewayError ? error : undefined;
  const code: AiGatewayErrorCode = gatewayError?.code ?? "provider_error";
  const reasons = gatewayError?.reasons ?? [];
  const detail = describeAiFailure(reasons);
  return NextResponse.json(
    {
      ok: false,
      error: fallbackMessage,
      code,
      ...(reasons.length > 0 ? { reasons: [...reasons] } : {}),
      ...(detail ? { detail } : {}),
      ...(gatewayError?.retryAfterMs !== undefined
        ? { retryAfterMs: gatewayError.retryAfterMs }
        : {}),
    },
    { status: AI_STATUS_BY_ERROR[code] }
  );
}
