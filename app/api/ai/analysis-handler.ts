import { AiGatewayError } from "@/lib/ai/errors";
import { MAX_ANALYSIS_REQUEST_CHARS } from "@/lib/ai/schemas/analysis-request";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireSession, type VerifiedSession } from "@/lib/auth/guards";
import { aiErrorResponse } from "./error-response";

type SafeParser<T> = {
  safeParse(value: unknown):
    | { success: true; data: T }
    | { success: false };
};

export type AiAnalysisRouteService<T, Result> = (
  value: T,
  context: { session: VerifiedSession; signal: AbortSignal }
) => Promise<Result>;

async function readBoundedBody(request: Request): Promise<string> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) return text + decoder.decode();
    size += chunk.value.byteLength;
    if (size > MAX_ANALYSIS_REQUEST_CHARS) {
      await reader.cancel();
      throw new AiGatewayError({
        code: "policy_blocked",
        message: "Request body is too large.",
        status: 413,
      });
    }
    text += decoder.decode(chunk.value, { stream: true });
  }
}

export function createAiAnalysisPostHandler<T, Result>(dependencies: Readonly<{
  schema: SafeParser<T>;
  service: AiAnalysisRouteService<T, Result>;
  invalidRequestMessage: string;
  failureMessage: string;
  authenticate?: () => Promise<VerifiedSession | null>;
}>) {
  return async function handler(request: Request) {
    const session = await (dependencies.authenticate ?? requireSession)();
    if (!session) return jsonError("Not authenticated", 401);
    const declaredLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_ANALYSIS_REQUEST_CHARS) {
      return jsonError("Request body is too large", 413);
    }
    if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      return jsonError("Expected an application/json request body", 415);
    }

    let value: unknown;
    try {
      const text = await readBoundedBody(request);
      value = JSON.parse(text) as unknown;
    } catch (error) {
      if (error instanceof AiGatewayError && error.status === 413) {
        return jsonError("Request body is too large", 413);
      }
      return jsonError("Invalid JSON request body", 400);
    }
    const parsed = dependencies.schema.safeParse(value);
    if (!parsed.success) return jsonError(dependencies.invalidRequestMessage, 400);

    try {
      return jsonOk(await dependencies.service(parsed.data, { session, signal: request.signal }));
    } catch (error) {
      return aiErrorResponse(error, dependencies.failureMessage);
    }
  };
}
