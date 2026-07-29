import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  readConfiguration: vi.fn(),
  generateDrafts: vi.fn(),
  gateway: { listModels: vi.fn(), complete: vi.fn() },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/guards", () => ({ requireSession: mocks.requireSession }));
vi.mock("@/lib/ai/openrouter/config", () => ({
  readOpenRouterConfiguration: mocks.readConfiguration,
}));
vi.mock("@/lib/ai/openrouter/client", () => ({
  OpenRouterClient: vi.fn(function OpenRouterClient() {
    return mocks.gateway;
  }),
}));
vi.mock("@/lib/testing/ai/generate-tests", () => ({
  generateAiTestDrafts: mocks.generateDrafts,
}));

import {
  AI_DRAFT_LIMITS,
  AI_DRAFT_PRIVACY,
  AI_DRAFT_PROVIDER,
  readAiDraftModel,
} from "@/lib/ai/draft-policy";
import { AiGatewayError } from "@/lib/ai/errors";
import { POST } from "./route";

const session = {
  userId: "user-1",
  teamId: "team-1",
  email: "user@example.com",
  role: "member",
  name: "User",
};

function validBody() {
  return {
    operation: {
      endpointId: "endpoint-1",
      method: "GET",
      path: "/health",
      summary: "Health",
      description: "",
      tags: [],
      parameters: [],
      authentication: [],
      requestBody: null,
      responses: [],
    },
    goals: ["happy-path"],
  };
}

function request(body: unknown) {
  return new Request("http://localhost/api/ai/generate-tests", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue(session);
  mocks.readConfiguration.mockReturnValue({
    configured: true,
    config: {
      apiKey: "server-secret",
      baseUrl: "https://openrouter.ai/api/v1",
      appName: "Contract Tester",
      appUrl: "https://contract-tester.example",
      timeoutMs: 30_000,
    },
  });
  mocks.generateDrafts.mockResolvedValue({
    draftOnly: true,
    requiresReview: true,
    drafts: [],
    coverageNotes: [],
    warnings: [],
    provenance: { requestId: "request-1" },
  });
});

describe("POST /api/ai/generate-tests", () => {
  it("requires authentication before reading or generating", async () => {
    mocks.requireSession.mockResolvedValue(null);

    const response = await POST(request(validBody()));

    expect(response.status).toBe(401);
    expect(mocks.generateDrafts).not.toHaveBeenCalled();
  });

  it("rejects invalid and oversized request bodies before gateway creation", async () => {
    const invalid = await POST(request({ model: "acme/structured" }));
    expect(invalid.status).toBe(400);

    const oversized = new Request("http://localhost/api/ai/generate-tests", {
      method: "POST",
      headers: { "content-length": "300000" },
      body: "{}",
    });
    const tooLarge = await POST(oversized);
    expect(tooLarge.status).toBe(413);
    expect(mocks.generateDrafts).not.toHaveBeenCalled();
  });

  it("returns an explicit review-only result without persisting or executing", async () => {
    const response = await POST(request(validBody()));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      data: { draftOnly: true, requiresReview: true },
    });
    expect(mocks.generateDrafts).toHaveBeenCalledWith(
      expect.objectContaining({
        model: readAiDraftModel(),
        limits: AI_DRAFT_LIMITS,
        provider: AI_DRAFT_PROVIDER,
        privacy: AI_DRAFT_PRIVACY,
      }),
      mocks.gateway,
      expect.objectContaining({
        userId: expect.stringMatching(/^ai-user-/),
        signal: expect.any(AbortSignal),
      })
    );
  });

  it("refuses client-supplied model, budget, routing or privacy overrides", async () => {
    const overrides = [
      { model: "acme/expensive" },
      { limits: { maxCostUsd: 25 } },
      { provider: { allowFallbacks: true } },
      { privacy: { zeroDataRetention: false } },
    ];

    for (const override of overrides) {
      const response = await POST(request({ ...validBody(), ...override }));
      expect(response.status).toBe(400);
    }
    expect(mocks.generateDrafts).not.toHaveBeenCalled();
  });

  it("fails safely when OpenRouter is not configured", async () => {
    mocks.readConfiguration.mockReturnValue({ configured: false });

    const response = await POST(request(validBody()));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      ok: false,
      code: "configuration_error",
    });
    expect(mocks.generateDrafts).not.toHaveBeenCalled();
  });

  it("never returns raw provider errors or server credentials", async () => {
    const secret = "server-secret";
    mocks.generateDrafts.mockRejectedValue(new AiGatewayError({
      code: "provider_error",
      message: `Bearer ${secret}; raw upstream body`,
    }));

    const response = await POST(request(validBody()));
    const serialized = JSON.stringify(await response.json());

    expect(response.status).toBe(502);
    expect(serialized).toContain("provider_error");
    expect(serialized).not.toMatch(/server-secret|raw upstream|bearer/i);
  });
});
