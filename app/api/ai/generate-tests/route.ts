import { NextResponse } from "next/server";
import { buildAiDraftRequest } from "@/lib/ai/draft-policy";
import { AiGatewayError, type AiGatewayErrorCode } from "@/lib/ai/errors";
import { OpenRouterClient } from "@/lib/ai/openrouter/client";
import { readOpenRouterConfiguration } from "@/lib/ai/openrouter/config";
import {
  generateTestDraftClientRequestSchema,
  MAX_GENERATE_TEST_REQUEST_CHARS,
} from "@/lib/ai/schemas/generate-test-request";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireSession } from "@/lib/auth/guards";
import { stableHash } from "@/lib/swagger/hash";
import { generateAiTestDrafts } from "@/lib/testing/ai/generate-tests";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS_BY_ERROR: Record<AiGatewayErrorCode, number> = {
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

function safeGenerationError(error: unknown) {
  const code: AiGatewayErrorCode = error instanceof AiGatewayError
    ? error.code
    : "provider_error";
  return NextResponse.json(
    { ok: false, error: "AI test draft generation failed.", code },
    { status: STATUS_BY_ERROR[code] }
  );
}

async function readRequestBody(request: Request): Promise<unknown> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_GENERATE_TEST_REQUEST_CHARS) {
    throw new AiGatewayError({
      code: "policy_blocked",
      message: "AI draft request body is too large.",
      status: 413,
    });
  }
  const text = await request.text();
  if (text.length > MAX_GENERATE_TEST_REQUEST_CHARS) {
    throw new AiGatewayError({
      code: "policy_blocked",
      message: "AI draft request body is too large.",
      status: 413,
    });
  }
  return JSON.parse(text) as unknown;
}

export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_GENERATE_TEST_REQUEST_CHARS) {
    return jsonError("Request body is too large", 413);
  }
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return jsonError("Expected an application/json request body", 415);
  }

  let body: unknown;
  try {
    body = await readRequestBody(request);
  } catch (error) {
    if (error instanceof AiGatewayError && error.status === 413) {
      return jsonError("Request body is too large", 413);
    }
    return jsonError("Invalid JSON request body", 400);
  }
  const parsed = generateTestDraftClientRequestSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid AI test draft request", 400);

  let configuration;
  try {
    configuration = readOpenRouterConfiguration();
  } catch {
    return safeGenerationError(
      new AiGatewayError({ code: "configuration_error", message: "Invalid AI configuration." })
    );
  }
  if (!configuration.configured) {
    return safeGenerationError(
      new AiGatewayError({ code: "configuration_error", message: "AI is not configured." })
    );
  }

  try {
    const result = await generateAiTestDrafts(
      buildAiDraftRequest(parsed.data),
      new OpenRouterClient(configuration.config),
      {
        userId: `ai-user-${stableHash(`${session.teamId}:${session.userId}`)}`,
        signal: request.signal,
      }
    );
    return jsonOk(result);
  } catch (error) {
    return safeGenerationError(error);
  }
}
