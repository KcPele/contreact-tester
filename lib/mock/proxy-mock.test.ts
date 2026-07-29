import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  loadTeamMockEndpoints: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/guards", () => ({ requireSession: mocks.requireSession }));
vi.mock("./team-endpoints", () => ({
  loadTeamMockEndpoints: mocks.loadTeamMockEndpoints,
}));

import { isSameOriginMockTarget, resolveProxiedMock } from "./proxy-mock";

const SELF = "http://localhost:3000/api/proxy";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue({ teamId: "team-1", userId: "user-1" });
  mocks.loadTeamMockEndpoints.mockResolvedValue([
    {
      id: "e-1",
      backendId: "backend-1",
      name: "Transactions",
      method: "GET",
      path: "/treasury/ptf-vault/user-transactions",
      parameters: [],
      responses: [{
        status: "200",
        contentType: "application/json",
        schema: { type: "object", required: ["total"], properties: { total: { type: "integer" } } },
      }],
    },
  ]);
});

describe("isSameOriginMockTarget", () => {
  it("recognises this app's own mock URL", () => {
    expect(isSameOriginMockTarget("http://localhost:3000/api/mock/backend-1/users", SELF)).toBe(true);
  });

  it("refuses a remote host that merely exposes an /api/mock path", () => {
    expect(isSameOriginMockTarget("https://evil.test/api/mock/backend-1/users", SELF)).toBe(false);
  });

  it("refuses a same-origin URL that is not a mock path", () => {
    expect(isSameOriginMockTarget("http://localhost:3000/api/endpoints", SELF)).toBe(false);
    expect(isSameOriginMockTarget("http://localhost:3000/api/mock/backend-1", SELF)).toBe(false);
  });

  it("refuses malformed input rather than throwing", () => {
    expect(isSameOriginMockTarget("not a url", SELF)).toBe(false);
  });
});

describe("resolveProxiedMock", () => {
  it("serves the documented response using the proxy caller's session", async () => {
    const result = await resolveProxiedMock(
      "http://localhost:3000/api/mock/backend-1/treasury/ptf-vault/user-transactions",
      "GET"
    );

    expect(result.status).toBe(200);
    expect(result.ok).toBe(true);
    expect(result.headers["x-contract-tester-mock"]).toBe("1");
    expect(JSON.parse(result.bodyText)).toHaveProperty("total");
    expect(mocks.loadTeamMockEndpoints).toHaveBeenCalledWith("team-1", "backend-1");
  });

  it("preserves the query string so status selection works", async () => {
    const result = await resolveProxiedMock(
      "http://localhost:3000/api/mock/backend-1/treasury/ptf-vault/user-transactions?__status=404",
      "GET"
    );

    expect(result.status).toBe(409);
  });

  it("returns 401 when there is no session", async () => {
    mocks.requireSession.mockResolvedValue(null);

    const result = await resolveProxiedMock(
      "http://localhost:3000/api/mock/backend-1/anything",
      "GET"
    );

    expect(result.status).toBe(401);
    expect(mocks.loadTeamMockEndpoints).not.toHaveBeenCalled();
  });

  it("returns 404 when the backend has no endpoints", async () => {
    mocks.loadTeamMockEndpoints.mockResolvedValue([]);

    const result = await resolveProxiedMock(
      "http://localhost:3000/api/mock/backend-1/anything",
      "GET"
    );

    expect(result.status).toBe(404);
  });

  it("answers 404 for an undocumented path", async () => {
    const result = await resolveProxiedMock(
      "http://localhost:3000/api/mock/backend-1/not/documented",
      "GET"
    );

    expect(result.status).toBe(404);
  });
});
