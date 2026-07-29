import "server-only";

import { requireSession } from "@/lib/auth/guards";
import { createEndpointMockHandler } from "./mock-handler";
import { loadTeamMockEndpoints } from "./team-endpoints";

/**
 * Short-circuits a proxied request that targets this app's own mock.
 *
 * The proxy performs a server-side fetch, which carries no browser cookie, so a
 * request routed back to `/api/mock/...` would arrive unauthenticated and be
 * rejected — the app would be unable to use its own mock. Resolving it in
 * process instead uses the session that reached the proxy, which is exactly the
 * caller's own identity.
 *
 * Only same-origin targets qualify, so a remote host that happens to expose an
 * `/api/mock/` path can never be served from local data.
 */

export type ProxyMockResult = {
  ok: boolean;
  status: number;
  headers: Record<string, string>;
  bodyText: string;
};

const MOCK_PATH = /^\/api\/mock\/([^/]+)\/(.*)$/;

export function isSameOriginMockTarget(target: string, requestUrl: string): boolean {
  try {
    const parsed = new URL(target);
    const self = new URL(requestUrl);
    return parsed.origin === self.origin && MOCK_PATH.test(parsed.pathname);
  } catch {
    return false;
  }
}

export async function resolveProxiedMock(
  target: string,
  method: string
): Promise<ProxyMockResult> {
  const parsed = new URL(target);
  const match = MOCK_PATH.exec(parsed.pathname);
  if (!match) {
    return {
      ok: false,
      status: 404,
      headers: {},
      bodyText: JSON.stringify({ error: "Not a mock URL." }),
    };
  }

  const session = await requireSession();
  if (!session) {
    return {
      ok: false,
      status: 401,
      headers: {},
      bodyText: JSON.stringify({
        error: "Sign in to the team that owns this backend to use its mock.",
      }),
    };
  }

  const [, backendId, rest] = match;
  const endpoints = await loadTeamMockEndpoints(session.teamId, backendId);
  if (endpoints.length === 0) {
    return {
      ok: false,
      status: 404,
      headers: {},
      bodyText: JSON.stringify({
        error: `No endpoints are configured for backend "${backendId}".`,
      }),
    };
  }

  const handler = createEndpointMockHandler(endpoints, {
    seed: `${session.teamId}:${backendId}`,
  });
  const result = handler({ method, url: `/${rest}${parsed.search}` });

  return {
    ok: result.status >= 200 && result.status < 300,
    status: result.status,
    headers: { ...result.headers, "x-contract-tester-mock": "1" },
    bodyText: result.body,
  };
}
