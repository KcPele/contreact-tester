import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import { allowedMethods, compileRoutes, matchRoute } from "./route-matcher";
import { schemaExample } from "./schema-example";

/**
 * Pure request → response mapping for the mock server.
 *
 * Kept free of `node:http` so the whole behaviour is testable without sockets,
 * and so the same handler can later back an in-browser preview.
 */

export type MockRequest = {
  method: string;
  url: string;
};

export type MockResponse = {
  status: number;
  headers: Record<string, string>;
  body: string;
};

/**
 * Slightly wider than `PortableEndpointDefinition`: the in-app mock reads live
 * definitions that still carry the spec's documented `example`, which the
 * portable export strips.
 */
export type MockEndpoint = {
  id: string;
  method: string;
  path: string;
  responses: ReadonlyArray<{
    status: string;
    contentType?: string;
    schema?: unknown;
    example?: string;
  }>;
};

export type MockHandlerOptions = {
  seed?: string;
  /** Query parameter that selects a documented status, e.g. `?__status=404`. */
  statusParameter?: string;
};

const DEFAULT_STATUS_PARAMETER = "__status";
const JSON_CONTENT_TYPE = "application/json";

function jsonResponse(status: number, body: unknown, contentType = JSON_CONTENT_TYPE): MockResponse {
  return {
    status,
    headers: { "content-type": contentType },
    body: typeof body === "string" ? body : JSON.stringify(body, null, 2),
  };
}

function statusRank(status: string): number {
  const numeric = Number.parseInt(status, 10);
  if (!Number.isFinite(numeric)) return 900;
  if (numeric >= 200 && numeric < 300) return 0;
  if (numeric >= 300 && numeric < 400) return 1;
  return 2;
}

export function createMockHandler(
  content: TestingProjectContent,
  options: MockHandlerOptions = {}
) {
  return createEndpointMockHandler(content.endpoints, {
    seed: content.backend.id,
    ...options,
  });
}

/**
 * The same behaviour driven by endpoint definitions alone, so the in-app mock
 * route can serve a team's live endpoints without an exported project.
 */
export function createEndpointMockHandler(
  endpoints: readonly MockEndpoint[],
  options: MockHandlerOptions & { seed: string }
) {
  const routes = compileRoutes(endpoints);
  const statusParameter = options.statusParameter ?? DEFAULT_STATUS_PARAMETER;
  const seed = options.seed;

  return function handle(request: MockRequest): MockResponse {
    let parsed: URL;
    try {
      parsed = new URL(request.url, "http://mock.local");
    } catch {
      return jsonResponse(400, { error: "Malformed request URL." });
    }

    const match = matchRoute(routes, request.method, parsed.pathname);
    if (!match) {
      const allowed = allowedMethods(routes, parsed.pathname);
      if (allowed.length > 0) {
        return {
          status: 405,
          headers: { "content-type": JSON_CONTENT_TYPE, allow: allowed.join(", ") },
          body: JSON.stringify({
            error: `${request.method} is not documented for this path.`,
            allowed,
          }, null, 2),
        };
      }
      return jsonResponse(404, {
        error: `No documented endpoint matches ${request.method} ${parsed.pathname}.`,
      });
    }

    const requestedStatus = parsed.searchParams.get(statusParameter);
    const candidates = [...match.endpoint.responses].sort(
      (left, right) => statusRank(left.status) - statusRank(right.status)
    );
    const selected = requestedStatus
      ? candidates.find((response) => response.status === requestedStatus)
      : candidates[0];

    if (requestedStatus && !selected) {
      return jsonResponse(409, {
        error: `Status ${requestedStatus} is not documented for this endpoint.`,
        documented: candidates.map((response) => response.status),
      });
    }

    if (!selected) {
      // A documented endpoint with no documented response still answers, so a
      // suite exercising it sees a routing success rather than a false 404.
      return jsonResponse(204, "");
    }

    const status = Number.parseInt(selected.status, 10);
    // A documented example is real evidence from the specification, so it beats
    // anything synthesised from the schema.
    const documented = selected.example?.trim();
    const body = documented
      ? documented
      : selected.schema === undefined
        ? ""
        : schemaExample(selected.schema, {
            seed: `${seed}:${match.endpoint.id}:${selected.status}`,
          });

    return jsonResponse(
      Number.isFinite(status) ? status : 200,
      body,
      selected.contentType ?? JSON_CONTENT_TYPE
    );
  };
}
