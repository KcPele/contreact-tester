import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  executeControlRun: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/guards", () => ({ requireSession: mocks.requireSession }));
vi.mock("@/lib/testing/control-run", async () => {
  const actual = await vi.importActual<typeof import("@/lib/testing/control-run")>(
    "@/lib/testing/control-run"
  );
  return { ...actual, executeControlRun: mocks.executeControlRun };
});

import { POST } from "./route";

const session = {
  userId: "user-1",
  teamId: "team-1",
  email: "user@example.com",
  role: "member",
  name: "User",
};

function request(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/testing/runs", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const validBody = { manifest: { schemaVersion: 1 } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue(session);
  mocks.executeControlRun.mockResolvedValue({
    ok: true,
    run: { id: "run-1", total: 1, passed: 1, failed: 0, errors: 0, skipped: 0, results: [] },
    selected: 1,
    narrowed: false,
  });
});

describe("POST /api/testing/runs", () => {
  it("requires authentication before running anything", async () => {
    mocks.requireSession.mockResolvedValue(null);

    const response = await POST(request(validBody));

    expect(response.status).toBe(401);
    expect(mocks.executeControlRun).not.toHaveBeenCalled();
  });

  it("returns the run and a passed flag", async () => {
    const response = await POST(request(validBody));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      data: { selected: 1, narrowed: false, passed: true },
    });
  });

  it("reports failure without pretending the run passed", async () => {
    mocks.executeControlRun.mockResolvedValue({
      ok: true,
      run: { id: "run-1", total: 2, passed: 1, failed: 1, errors: 0, skipped: 0, results: [] },
      selected: 2,
      narrowed: false,
    });

    const body = await (await POST(request(validBody))).json();

    expect(body.data.passed).toBe(false);
  });

  it("rejects a non-JSON content type and an oversized body", async () => {
    const wrongType = await POST(request(validBody, { "content-type": "text/plain" }));
    expect(wrongType.status).toBe(415);

    const oversized = new Request("http://localhost/api/testing/runs", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "9000000" },
      body: "{}",
    });
    expect((await POST(oversized)).status).toBe(413);
  });

  it("rejects an unknown field rather than ignoring it", async () => {
    const response = await POST(request({ ...validBody, baseUrl: "https://evil.test" }));

    expect(response.status).toBe(400);
    expect(mocks.executeControlRun).not.toHaveBeenCalled();
  });

  it("propagates the executor's status for a configuration problem", async () => {
    mocks.executeControlRun.mockResolvedValue({
      ok: false,
      status: 503,
      error: "The server is missing runtime configuration for this project.",
      details: ["CT_BASE_URL_CORE is not set"],
    });

    const response = await POST(request(validBody));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      ok: false,
      details: ["CT_BASE_URL_CORE is not set"],
    });
  });

  it("never lets a caller supply credentials", async () => {
    await POST(request(validBody));

    const [, environment] = mocks.executeControlRun.mock.calls[0];
    expect(environment).toBe(process.env);
  });
});
