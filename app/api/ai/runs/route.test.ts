import { describe, expect, it, vi } from "vitest";
import type { SupervisedAgentLoopResult } from "@/lib/testing/ai/agent-loop";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/guards", () => ({ requireSession: vi.fn() }));

import { createSupervisedAgentPostHandler } from "./route";

const session = { userId: "user-a", teamId: "team-a", email: "a@example.test", role: "member" as const, name: "A" };
const body = {
  backendId: "backend-a", objective: "List tests",
  limits: { maxModelRequests: 2, maxToolTurns: 2, maxTestRequests: 2, maxTokens: 1_000, maxCostUsd: 0.5, maxElapsedMs: 10_000, maxOutputTokens: 256 },
};

describe("POST /api/ai/runs", () => {
  it("authenticates before invoking the injected service", async () => {
    const service = vi.fn();
    const handler = createSupervisedAgentPostHandler({ authenticate: async () => null, service });
    const response = await handler(new Request("http://local/api/ai/runs", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }));
    expect(response.status).toBe(401);
    expect(service).not.toHaveBeenCalled();
  });

  it("passes only a validated request and cancellation signal to the service", async () => {
    const result = { stopReason: "completed" } as SupervisedAgentLoopResult;
    const service = vi.fn().mockResolvedValue(result);
    const handler = createSupervisedAgentPostHandler({ authenticate: async () => session, service });
    const response = await handler(new Request("http://local/api/ai/runs", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }));
    expect(response.status).toBe(200);
    // Approvals default to empty: a request that grants nothing is the normal
    // case, and the schema fills it so the service never sees undefined.
    expect(service).toHaveBeenCalledWith(
      { ...body, approvals: [] },
      expect.objectContaining({ session, signal: expect.any(AbortSignal) })
    );
  });

  it("returns a stable safe error without raw provider details", async () => {
    const service = vi.fn().mockRejectedValue(new Error("Bearer upstream-secret-token"));
    const handler = createSupervisedAgentPostHandler({ authenticate: async () => session, service });
    const response = await handler(new Request("http://local/api/ai/runs", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }));
    expect(response.status).toBe(502);
    const text = await response.text();
    expect(text).not.toContain("upstream-secret");
    expect(text).toContain("provider_error");
  });
});
