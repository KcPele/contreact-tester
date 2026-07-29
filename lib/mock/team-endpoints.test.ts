import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findMany: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  db: { query: { endpoints: { findMany: mocks.findMany } } },
}));

import { loadTeamMockEndpoints } from "./team-endpoints";

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "endpoint-1",
    teamId: "team-1",
    name: "Get post",
    method: "GET",
    url: "https://api.example.com/posts/{id}?draft=1",
    headers: {
      __contract_tester_endpoint_meta__: JSON.stringify({
        responseDefinitions: [{
          status: "200",
          description: "",
          contentType: "application/json",
          schema: { type: "object", required: ["id"], properties: { id: { type: "integer" } } },
        }],
      }),
    },
    body: null,
    backendId: "backend-1",
    createdAt: new Date(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("loadTeamMockEndpoints", () => {
  it("returns only endpoints belonging to the requested backend", async () => {
    mocks.findMany.mockResolvedValue([
      row(),
      row({ id: "endpoint-2", backendId: "other-backend" }),
    ]);

    const endpoints = await loadTeamMockEndpoints("team-1", "backend-1");

    expect(endpoints.map((endpoint) => endpoint.id)).toEqual(["endpoint-1"]);
  });

  it("reduces an absolute URL to a pathname the router can match", async () => {
    mocks.findMany.mockResolvedValue([row()]);

    const [endpoint] = await loadTeamMockEndpoints("team-1", "backend-1");

    expect(endpoint.path).toBe("/posts/{id}");
  });

  it("carries documented response schemas through", async () => {
    mocks.findMany.mockResolvedValue([row()]);

    const [endpoint] = await loadTeamMockEndpoints("team-1", "backend-1");

    expect(endpoint.responses[0].status).toBe("200");
    expect(endpoint.responses[0].schema).toMatchObject({ type: "object" });
  });

  it("returns nothing when the team has no endpoints for that backend", async () => {
    mocks.findMany.mockResolvedValue([]);

    expect(await loadTeamMockEndpoints("team-1", "backend-1")).toEqual([]);
  });
});
