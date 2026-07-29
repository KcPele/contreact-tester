import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchOpenApiDocument } from "./openapi-url-import";

afterEach(() => vi.unstubAllGlobals());

describe("fetchOpenApiDocument", () => {
  it("posts a URL and returns validated specification text", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      ok: true,
      data: { text: "{}", sourceUrl: "https://example.com/openapi.json" },
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchOpenApiDocument("https://example.com/openapi.json")).resolves.toEqual({
      text: "{}",
      sourceUrl: "https://example.com/openapi.json",
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/openapi/import-url", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ url: "https://example.com/openapi.json" }),
    }));
  });

  it("surfaces the server's safe error message", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      ok: false,
      error: "The URL must point to a public HTTP or HTTPS address.",
    }), { status: 400, headers: { "content-type": "application/json" } })));

    await expect(fetchOpenApiDocument("http://localhost/openapi.json")).rejects.toThrow(
      "The URL must point to a public HTTP or HTTPS address."
    );
  });
});
