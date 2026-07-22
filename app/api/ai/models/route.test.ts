import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  readConfiguration: vi.fn(),
  loadModels: vi.fn(),
}));

vi.mock("next/cache", () => ({
  unstable_cache: (loader: () => unknown) => loader,
}));
vi.mock("@/lib/auth/guards", () => ({ requireSession: mocks.requireSession }));
vi.mock("@/lib/ai/openrouter/config", () => ({
  readOpenRouterConfiguration: mocks.readConfiguration,
}));
vi.mock("@/lib/ai/openrouter/catalogue-service", () => ({
  loadConfiguredOpenRouterModels: mocks.loadModels,
}));

import { GET } from "./route";

const session = {
  userId: "user-1",
  teamId: "team-1",
  email: "user@example.com",
  role: "member",
  name: "User",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue(session);
  mocks.readConfiguration.mockReturnValue({ configured: false });
});

describe("GET /api/ai/models", () => {
  it("requires the existing authenticated project session", async () => {
    mocks.requireSession.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ ok: false, error: "Not authenticated" });
    expect(mocks.loadModels).not.toHaveBeenCalled();
  });

  it("returns a safe unconfigured state without calling upstream", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      data: { configured: false, models: [] },
    });
    expect(mocks.loadModels).not.toHaveBeenCalled();
  });

  it("never exposes configured keys or raw upstream errors", async () => {
    const apiKey = "route-secret-key";
    mocks.readConfiguration.mockReturnValue({
      configured: true,
      config: {
        apiKey,
        baseUrl: "https://openrouter.ai/api/v1",
        appUrl: "https://contract-tester.example",
        appName: "Contract Tester",
        timeoutMs: 30_000,
      },
    });
    mocks.loadModels.mockRejectedValue(
      new Error(`Authorization: Bearer ${apiKey}; upstream private body`)
    );

    const response = await GET();
    const serialized = JSON.stringify(await response.json());

    expect(response.status).toBe(502);
    expect(serialized).toContain("AI model catalogue is unavailable");
    expect(serialized).not.toMatch(/route-secret-key|upstream private body|authorization/i);
  });
});
