import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/guards";
import { createEndpointMockHandler } from "@/lib/mock/mock-handler";
import { loadTeamMockEndpoints } from "@/lib/mock/team-endpoints";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * In-app mock server.
 *
 * Serves a backend's documented endpoints straight from the app, so a mock can
 * be used without installing the CLI. Responses are generated from the stored
 * response schemas and are stable for a given backend and status.
 *
 * Access is session-scoped: a caller must be signed in to the team that owns
 * the backend. That covers browser use and same-origin fetches; an
 * unauthenticated share link is deliberately not offered yet.
 */

type RouteContext = { params: Promise<{ backendId: string; path: string[] }> };

async function handle(request: Request, context: RouteContext): Promise<Response> {
  const session = await requireSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to the team that owns this backend to use its mock." },
      { status: 401 }
    );
  }

  const { backendId, path } = await context.params;
  const endpoints = await loadTeamMockEndpoints(session.teamId, backendId);
  if (endpoints.length === 0) {
    return NextResponse.json(
      { error: `No endpoints are configured for backend "${backendId}".` },
      { status: 404 }
    );
  }

  const search = new URL(request.url).search;
  const handler = createEndpointMockHandler(endpoints, {
    seed: `${session.teamId}:${backendId}`,
  });
  const result = handler({
    method: request.method,
    url: `/${path.join("/")}${search}`,
  });

  return new NextResponse(result.body || null, {
    status: result.status,
    headers: { ...result.headers, "x-contract-tester-mock": "1" },
  });
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const HEAD = handle;
export const OPTIONS = handle;
