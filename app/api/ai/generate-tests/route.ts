import { buildAiDraftRequest } from "@/lib/ai/draft-policy";
import { AiGatewayError } from "@/lib/ai/errors";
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
import { aiErrorResponse } from "../error-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";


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

  const generationError = (error: unknown) =>
    aiErrorResponse(error, "AI test draft generation failed.");

  let configuration;
  try {
    configuration = readOpenRouterConfiguration();
  } catch {
    return generationError(
      new AiGatewayError({ code: "configuration_error", message: "Invalid AI configuration." })
    );
  }
  if (!configuration.configured) {
    return generationError(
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
    return generationError(error);
  }
}
