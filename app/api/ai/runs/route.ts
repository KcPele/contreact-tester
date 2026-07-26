import { NextResponse } from "next/server";
import { AiGatewayError, type AiGatewayErrorCode } from "@/lib/ai/errors";
import {
  MAX_SUPERVISED_AGENT_REQUEST_CHARS,
  supervisedAgentRequestSchema,
  type SupervisedAgentRequest,
} from "@/lib/ai/schemas/supervised-agent-request";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireSession, type VerifiedSession } from "@/lib/auth/guards";
import type { SupervisedAgentLoopResult } from "@/lib/testing/ai/agent-loop";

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

export type SupervisedAgentRouteService = (
  request: SupervisedAgentRequest,
  context: { session: VerifiedSession; signal: AbortSignal }
) => Promise<SupervisedAgentLoopResult>;

type RouteDependencies = {
  authenticate?: () => Promise<VerifiedSession | null>;
  service: SupervisedAgentRouteService;
};

function safeError(error: unknown) {
  const code: AiGatewayErrorCode = error instanceof AiGatewayError
    ? error.code
    : "provider_error";
  return NextResponse.json(
    { ok: false, error: "Supervised AI test agent failed.", code },
    { status: STATUS_BY_ERROR[code] }
  );
}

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
      return safeError(error);
    }
  };
}

const unavailableService: SupervisedAgentRouteService = async () => {
  throw new AiGatewayError({
    code: "configuration_error",
    message: "The supervised agent executor is not connected.",
  });
};

export const POST = createSupervisedAgentPostHandler({ service: unavailableService });
