import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  fetchOpenApiFromUrl: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/guards", () => ({ requireSession: mocks.requireSession }));
vi.mock("@/lib/swagger/fetch-url", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/swagger/fetch-url")>();
  return { ...actual, fetchOpenApiFromUrl: mocks.fetchOpenApiFromUrl };
});

import { OpenApiUrlFetchError } from "@/lib/swagger/fetch-url";
import { POST } from "./route";

function request(body: unknown) {
  return new Request("http://localhost/api/openapi/import-url", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue({ userId: "user-1", teamId: "team-1" });
  mocks.fetchOpenApiFromUrl.mockResolvedValue({
    text: '{"openapi":"3.1.0","info":{"title":"API"},"paths":{}}',
    sourceUrl: "https://docs.example.com/openapi.json",
  });
});

describe("POST /api/openapi/import-url", () => {
  it("requires a verified session", async () => {
    mocks.requireSession.mockResolvedValue(null);

    const response = await POST(request({ url: "https://docs.example.com/openapi.json" }));

    expect(response.status).toBe(401);
    expect(mocks.fetchOpenApiFromUrl).not.toHaveBeenCalled();
  });

  it("rejects malformed request bodies before fetching", async () => {
    for (const body of [{}, { url: "" }, { url: "file:///tmp/spec.json" }, { url: 42 }]) {
      const response = await POST(request(body));
      expect(response.status).toBe(400);
    }
    expect(mocks.fetchOpenApiFromUrl).not.toHaveBeenCalled();
  });

  it("bounds the URL request body before parsing it", async () => {
    const response = await POST(new Request("http://localhost/api/openapi/import-url", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "5000" },
      body: "{}",
    }));

    expect(response.status).toBe(413);
    expect(mocks.fetchOpenApiFromUrl).not.toHaveBeenCalled();
  });

  it("returns bounded specification text from the validated downloader", async () => {
    const response = await POST(request({ url: "https://docs.example.com/openapi.json" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      data: {
        text: '{"openapi":"3.1.0","info":{"title":"API"},"paths":{}}',
        sourceUrl: "https://docs.example.com/openapi.json",
      },
    });
    expect(mocks.fetchOpenApiFromUrl).toHaveBeenCalledWith(
      "https://docs.example.com/openapi.json",
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });

  it.each([
    ["blocked", 400],
    ["too-large", 413],
    ["unsupported-content", 415],
    ["timed-out", 504],
    ["upstream", 502],
  ] as const)("maps %s download failures without exposing upstream details", async (code, status) => {
    mocks.fetchOpenApiFromUrl.mockRejectedValue(
      new OpenApiUrlFetchError(code, "private upstream detail")
    );

    const response = await POST(request({ url: "https://docs.example.com/openapi.json" }));
    const body = JSON.stringify(await response.json());

    expect(response.status).toBe(status);
    expect(body).not.toContain("private upstream detail");
  });
});
