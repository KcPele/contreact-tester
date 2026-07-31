import { AiGatewayError } from "@/lib/ai/errors";
import {
  MAX_SUPERVISED_AGENT_REQUEST_CHARS,
  supervisedAgentRequestSchema,
  type SupervisedAgentRequest,
} from "@/lib/ai/schemas/supervised-agent-request";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireSession, type VerifiedSession } from "@/lib/auth/guards";
import type { SupervisedAgentLoopResult } from "@/lib/testing/ai/agent-loop";
import { runSupervisedAgentRequest } from "@/lib/testing/ai/agent-runtime-service";
import { aiErrorResponse } from "../error-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type SupervisedAgentRouteService = (
  request: SupervisedAgentRequest,
  context: { session: VerifiedSession; signal: AbortSignal }
) => Promise<SupervisedAgentLoopResult>;

type RouteDependencies = {
  authenticate?: () => Promise<VerifiedSession | null>;
  service: SupervisedAgentRouteService;
};

async function readBody(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > MAX_SUPERVISED_AGENT_REQUEST_CHARS) {
    throw new AiGatewayError({ code: "policy_blocked", message: "Request body is too large.", status: 413 });
  }
  return JSON.parse(text) as unknown;
}

export function createSupervisedAgentPostHandler(dependencies: RouteDependencies) {
  return async function handler(request: Request) {
    const session = await (dependencies.authenticate ?? requireSession)();
    if (!session) return jsonError("Not authenticated", 401);
    const declaredLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_SUPERVISED_AGENT_REQUEST_CHARS) {
      return jsonError("Request body is too large", 413);
    }
    if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      return jsonError("Expected an application/json request body", 415);
    }

    let value: unknown;
    try {
      value = await readBody(request);
    } catch (error) {
      if (error instanceof AiGatewayError && error.status === 413) {
        return jsonError("Request body is too large", 413);
      }
      return jsonError("Invalid JSON request body", 400);
    }
    const parsed = supervisedAgentRequestSchema.safeParse(value);
    if (!parsed.success) return jsonError("Invalid supervised agent request", 400);

    try {
      return jsonOk(await dependencies.service(parsed.data, { session, signal: request.signal }));
    } catch (error) {
      return aiErrorResponse(error, "Supervised AI test agent failed.");
    }
  };
}

export const POST = createSupervisedAgentPostHandler({
  service: runSupervisedAgentRequest,
});
