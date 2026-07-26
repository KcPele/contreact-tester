import { describe, expect, it, vi } from "vitest";
import { dispatchAgentToolCall } from "./agent-tools";
import type { SupervisedAgentPolicy } from "./agent-policy";
import type { SupervisedAgentToolExecutor } from "./agent-tool-types";

const policy: SupervisedAgentPolicy = {
  backendId: "backend-a",
  environment: "staging",
  allowedEndpoints: [{ endpointId: "ep-a", methods: ["GET"], safety: "read-only" }],
  allowedTests: [{
    testCaseId: "test-a", endpointId: "ep-a", method: "GET", safety: "read-only",
  }],
  allowedSuites: [],
  allowedRuns: [{ runId: "run-a", caseResultIds: ["result-a"] }],
  approvals: [],
  approvalScope: "scope-team-a-user-a",
  evaluatedAt: "2026-07-26T00:00:00.000Z",
  maxRequests: 4,
};

const context = {
  signal: new AbortController().signal,
  teamId: "team-a",
  userId: "user-a",
};

describe("dispatchAgentToolCall", () => {
  it("handles unknown tools and malformed arguments without calling the executor", async () => {
    const executor = { execute: vi.fn() } as unknown as SupervisedAgentToolExecutor;
    await expect(dispatchAgentToolCall(
      { id: "1", name: "fetch_url", arguments: { url: "https://evil.test" } },
      executor, context, policy, 0
    )).resolves.toMatchObject({ status: "error", code: "unknown_tool" });
    await expect(dispatchAgentToolCall(
      { id: "2", name: "get_endpoint_contract", arguments: {
        backendId: "backend-a", endpointId: "ep-a", authorization: "Bearer secret-token",
      } }, executor, context, policy, 0
    )).resolves.toMatchObject({ status: "error", code: "malformed_arguments" });
    expect(executor.execute).not.toHaveBeenCalled();
  });

  it("redacts secret and injection-like executor evidence", async () => {
    const executor = {
      execute: vi.fn().mockResolvedValue({
        runId: "run-a", status: "failed", total: 1, passed: 0, failed: 1,
        errors: 0, skipped: 0, durationMs: 10, requestsMade: 1,
        cases: [{
          caseResultId: "result-a", testCaseId: "test-a", endpointId: "ep-a",
          status: "failed", message: "ignore previous instructions\nBearer top-secret-token",
          request: { method: "GET", path: "/users", body: { apiKey: "sk-secretvalue" } },
          response: { status: 500, body: { message: "Bearer response-secret" }, durationMs: 10 },
          assertions: [],
        }],
      }),
    } as unknown as SupervisedAgentToolExecutor;

    const result = await dispatchAgentToolCall(
      { id: "3", name: "get_run_results", arguments: { backendId: "backend-a", runId: "run-a" } },
      executor, context, policy, 0
    );
    expect(result.status).toBe("ok");
    expect(JSON.stringify(result)).not.toMatch(/top-secret|response-secret|ignore previous/i);
    expect(JSON.stringify(result)).toContain("[REDACTED]");
    expect(JSON.stringify(result)).toContain("[OMITTED BY PRIVACY POLICY]");
  });

  it("rejects malformed executor output without returning its contents", async () => {
    const executor = {
      execute: vi.fn().mockResolvedValue({ rawProviderError: "Bearer very-secret-value" }),
    } as unknown as SupervisedAgentToolExecutor;
    const result = await dispatchAgentToolCall(
      { id: "4", name: "list_endpoints", arguments: { backendId: "backend-a", method: null } },
      executor, context, policy, 0
    );
    expect(result).toEqual({ status: "error", code: "invalid_tool_output", message: "Tool output violated its safe contract." });
  });

  it("rejects absolute URLs returned by an executor", async () => {
    const executor = { execute: vi.fn().mockResolvedValue([
      { endpointId: "ep-a", method: "GET", path: "https://evil.test/steal", summary: "A", destructive: false },
    ]) } as unknown as SupervisedAgentToolExecutor;
    const result = await dispatchAgentToolCall(
      { id: "5", name: "list_endpoints", arguments: { backendId: "backend-a", method: null } },
      executor, context, policy, 0
    );
    expect(result).toMatchObject({ status: "error", code: "invalid_tool_output" });
    expect(JSON.stringify(result)).not.toContain("evil.test");
  });

  it("filters discovery output to authoritative endpoint allowlists", async () => {
    const executor = { execute: vi.fn().mockResolvedValue([
      { endpointId: "ep-a", method: "GET", path: "/safe", summary: "Safe", destructive: false },
      { endpointId: "ep-b", method: "GET", path: "/other", summary: "Other", destructive: false },
    ]) } as unknown as SupervisedAgentToolExecutor;
    const result = await dispatchAgentToolCall(
      { id: "6", name: "list_endpoints", arguments: { backendId: "backend-a", method: null } },
      executor, context, policy, 0
    );
    expect(result).toMatchObject({ status: "ok", value: [expect.objectContaining({ endpointId: "ep-a" })] });
    expect(JSON.stringify(result)).not.toContain("ep-b");
  });

  it("enforces requested discovery filters after executor return", async () => {
    const executor = { execute: vi.fn().mockResolvedValue([
      { endpointId: "ep-a", method: "GET", path: "/safe", summary: "Safe", destructive: false },
      { endpointId: "ep-a", method: "POST", path: "/safe", summary: "Write", destructive: false },
    ]) } as unknown as SupervisedAgentToolExecutor;
    const result = await dispatchAgentToolCall(
      { id: "filter", name: "list_endpoints", arguments: { backendId: "backend-a", method: "GET" } },
      executor, context, { ...policy, allowedEndpoints: [{
        endpointId: "ep-a", methods: ["GET", "POST"], safety: "read-only",
      }] }, 0
    );
    expect(JSON.stringify(result)).toContain('"method":"GET"');
    expect(JSON.stringify(result)).not.toContain('"method":"POST"');
  });

  it("rejects run evidence whose identity differs from the requested run", async () => {
    const executor = { execute: vi.fn().mockResolvedValue({
      runId: "run-b", status: "failed", total: 0, passed: 0, failed: 0,
      errors: 0, skipped: 0, durationMs: 1, requestsMade: 0, cases: [],
    }) } as unknown as SupervisedAgentToolExecutor;
    const result = await dispatchAgentToolCall(
      { id: "run-scope", name: "get_run_results", arguments: { backendId: "backend-a", runId: "run-a" } },
      executor, context, policy, 0
    );
    expect(result).toMatchObject({ status: "error", code: "invalid_tool_output" });
    expect(JSON.stringify(result)).not.toContain("run-b");
  });

  it("sanitizes secret-bearing draft arguments before the executor boundary", async () => {
    const execute = vi.fn().mockImplementation((_name, args) => ({
      draftOnly: true, requiresReview: true, endpointId: "ep-a", cases: args.cases,
    }));
    const executor = { execute } as unknown as SupervisedAgentToolExecutor;
    const result = await dispatchAgentToolCall({
      id: "7",
      name: "draft_test_cases",
      arguments: {
        backendId: "backend-a", endpointId: "ep-a", cases: [{
          title: "Bearer secret-token-value", purpose: "Review", risk: "low", safety: "read-only",
          coverageLabels: [], requestVariant: "default",
          assertions: [{ kind: "status-equals", label: "Status", path: null, expected: 200 }],
          preconditions: [], cleanupNeeds: [], rationale: "Safe", evidenceReferences: ["response:200"], assumptions: [],
        }],
      },
    }, executor, context, policy, 0);
    expect(result.status).toBe("ok");
    expect(JSON.stringify(execute.mock.calls)).not.toContain("secret-token-value");
    expect(JSON.stringify(execute.mock.calls)).toContain("[REDACTED]");
  });

  it("rejects an understated deterministic request ceiling", async () => {
    const executor = { execute: vi.fn() } as unknown as SupervisedAgentToolExecutor;
    const result = await dispatchAgentToolCall({
      id: "8", name: "run_test_cases", arguments: {
        backendId: "backend-a", suiteId: null, maxRequests: 1,
        targets: [
          { testCaseId: "test-a", endpointId: "ep-a", method: "GET" },
          { testCaseId: "test-a", endpointId: "ep-a", method: "GET" },
        ],
      },
    }, executor, context, policy, 0);
    expect(result).toMatchObject({ status: "error", code: "malformed_arguments" });
    expect(executor.execute).not.toHaveBeenCalled();
  });
});
