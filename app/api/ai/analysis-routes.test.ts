import { describe, expect, it, vi } from "vitest";
import { AiGatewayError } from "@/lib/ai/errors";
import type {
  CoverageAnalysisResult,
  FailureAnalysisResult,
} from "@/lib/testing/ai/analysis-types";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/guards", () => ({ requireSession: vi.fn() }));

import { createCoverageAnalysisPostHandler } from "./coverage-gaps/route";
import { createFailureAnalysisPostHandler } from "./explain-failure/route";

const session = {
  userId: "user-a",
  teamId: "team-a",
  email: "a@example.test",
  role: "member" as const,
  name: "A",
};

function request(path: string, body: unknown) {
  return new Request(`http://local${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("AI analysis routes", () => {
  it("authenticates before loading failure evidence", async () => {
    const service = vi.fn();
    const handler = createFailureAnalysisPostHandler({
      authenticate: async () => null,
      service,
    });
    const response = await handler(request("/api/ai/explain-failure", {
      backendId: "backend-a",
      runId: "run-a",
      completedAt: "2026-07-26T10:00:01.000Z",
    }));
    expect(response.status).toBe(401);
    expect(service).not.toHaveBeenCalled();
  });

  it("rejects caller-selected models at the route boundary", async () => {
    const service = vi.fn();
    const handler = createFailureAnalysisPostHandler({
      authenticate: async () => session,
      service,
    });
    const response = await handler(request("/api/ai/explain-failure", {
      backendId: "backend-a",
      runId: "run-a",
      completedAt: "2026-07-26T10:00:01.000Z",
      model: "attacker/model",
    }));
    expect(response.status).toBe(400);
    expect(service).not.toHaveBeenCalled();
  });

  it("passes only validated coverage input and a cancellation signal", async () => {
    const result = { kind: "coverage-gaps" } as CoverageAnalysisResult;
    const service = vi.fn().mockResolvedValue(result);
    const handler = createCoverageAnalysisPostHandler({
      authenticate: async () => session,
      service,
    });
    const body = { backendId: "backend-a", snapshotHash: "1234abcd" };
    const response = await handler(request("/api/ai/coverage-gaps", body));
    expect(response.status).toBe(200);
    expect(service).toHaveBeenCalledWith(
      body,
      expect.objectContaining({ session, signal: expect.any(AbortSignal) })
    );
  });

  it("never returns raw provider errors", async () => {
    const service = vi.fn().mockRejectedValue(new AiGatewayError({
      code: "provider_error",
      message: "Bearer upstream-secret-token",
    }));
    const handler = createFailureAnalysisPostHandler({
      authenticate: async () => session,
      service: service as unknown as () => Promise<FailureAnalysisResult>,
    });
    const response = await handler(request("/api/ai/explain-failure", {
      backendId: "backend-a",
      runId: "run-a",
      completedAt: "2026-07-26T10:00:01.000Z",
    }));
    expect(response.status).toBe(502);
    const text = await response.text();
    expect(text).not.toContain("upstream-secret");
    expect(text).toContain("provider_error");
  });

  it("bounds streamed bodies without relying on content-length", async () => {
    const service = vi.fn();
    const handler = createFailureAnalysisPostHandler({
      authenticate: async () => session,
      service,
    });
    const response = await handler(new Request("http://local/api/ai/explain-failure", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ padding: "x".repeat(17_000) }),
    }));
    expect(response.status).toBe(413);
    expect(service).not.toHaveBeenCalled();
  });
});
