import { describe, expect, it } from "vitest";
import { evaluateAgentToolPolicy, type SupervisedAgentPolicy } from "./agent-policy";

const policy: SupervisedAgentPolicy = {
  backendId: "backend-a",
  environment: "staging",
  allowedEndpoints: [
    { endpointId: "users-list", methods: ["GET"], safety: "read-only" },
    { endpointId: "users-create", methods: ["POST"], safety: "state-changing" },
    { endpointId: "users-delete", methods: ["DELETE"], safety: "destructive" },
  ],
  allowedTests: [
    { testCaseId: "test-read", endpointId: "users-list", method: "GET", safety: "read-only" },
    { testCaseId: "test-write", endpointId: "users-create", method: "POST", safety: "state-changing" },
    { testCaseId: "test-delete", endpointId: "users-delete", method: "DELETE", safety: "destructive" },
  ],
  allowedSuites: [{ suiteId: "suite-a", testCaseIds: ["test-read"] }],
  allowedRuns: [{ runId: "run-a", caseResultIds: [] }],
  approvals: [],
  approvalScope: "scope-team-a-user-a",
  evaluatedAt: "2026-07-26T00:00:00.000Z",
  maxRequests: 8,
};

describe("evaluateAgentToolPolicy", () => {
  it("denies cross-backend and non-allowlisted endpoint access", () => {
    expect(evaluateAgentToolPolicy("list_endpoints", {
      backendId: "backend-b", method: null,
    }, policy, 0)).toMatchObject({ outcome: "denied", code: "backend_scope" });
    expect(evaluateAgentToolPolicy("get_endpoint_contract", {
      backendId: "backend-a", endpointId: "missing",
    }, policy, 0)).toMatchObject({ outcome: "denied", code: "endpoint_scope" });
  });

  it("requires explicit confirmation for state-changing runs", () => {
    const args = {
      backendId: "backend-a",
      suiteId: null,
      targets: [{ testCaseId: "test-write", endpointId: "users-create", method: "POST" as const }],
      maxRequests: 1,
    };
    const decision = evaluateAgentToolPolicy("run_test_cases", args, policy, 0);

    expect(decision).toMatchObject({ outcome: "confirmation_required", code: "state_change" });
    if (decision.outcome !== "confirmation_required") throw new Error("Expected confirmation");
    expect(decision.confirmationId).toMatch(/^agent-confirm-/);

    const approved = evaluateAgentToolPolicy("run_test_cases", args, {
      ...policy,
      approvals: [{
        confirmationId: decision.confirmationId,
        approvedBy: "reviewer-a",
        approvedAt: "2026-07-25T23:59:00.000Z",
        expiresAt: "2026-07-26T00:05:00.000Z",
      }],
    }, 0);
    expect(approved).toMatchObject({
      outcome: "allowed",
      approval: { approvedBy: "reviewer-a" },
    });
  });

  it("always denies destructive and production execution", () => {
    const destructive = evaluateAgentToolPolicy("run_test_cases", {
      backendId: "backend-a",
      suiteId: null,
      targets: [{ testCaseId: "test-delete", endpointId: "users-delete", method: "DELETE" }],
      maxRequests: 1,
    }, policy, 0);
    expect(destructive).toMatchObject({ outcome: "denied", code: "destructive_target" });

    const production = { ...policy, environment: "production" as const };
    expect(evaluateAgentToolPolicy("run_test_cases", {
      backendId: "backend-a",
      suiteId: null,
      targets: [{ testCaseId: "test-read", endpointId: "users-list", method: "GET" }],
      maxRequests: 1,
    }, production, 0)).toMatchObject({ outcome: "denied", code: "production_target" });
  });

  it("enforces method allowlists and remaining request budget", () => {
    const args = {
      backendId: "backend-a",
      suiteId: null,
      targets: [{ testCaseId: "test-read", endpointId: "users-list", method: "POST" as const }],
      maxRequests: 1,
    };
    expect(evaluateAgentToolPolicy("run_test_cases", args, policy, 0))
      .toMatchObject({ outcome: "denied", code: "method_scope" });

    expect(evaluateAgentToolPolicy("run_test_cases", {
      ...args,
      targets: [{ testCaseId: "test-read", endpointId: "users-list", method: "GET" as const }],
      maxRequests: 3,
    }, policy, 6)).toMatchObject({ outcome: "denied", code: "request_budget" });
  });

  it("authorizes the exact test-endpoint-method tuple, not independent IDs", () => {
    expect(evaluateAgentToolPolicy("run_test_cases", {
      backendId: "backend-a",
      suiteId: null,
      targets: [{ testCaseId: "test-write", endpointId: "users-list", method: "GET" }],
      maxRequests: 1,
    }, policy, 0)).toMatchObject({ outcome: "denied", code: "test_scope" });
  });

  it("denies destructive classifications independently of HTTP method", () => {
    const destructivePost = {
      ...policy,
      allowedTests: policy.allowedTests.map((test) =>
        test.testCaseId === "test-write" ? { ...test, safety: "destructive" as const } : test
      ),
    };
    expect(evaluateAgentToolPolicy("run_test_cases", {
      backendId: "backend-a", suiteId: null,
      targets: [{ testCaseId: "test-write", endpointId: "users-create", method: "POST" }],
      maxRequests: 1,
    }, destructivePost, 0)).toMatchObject({ outcome: "denied", code: "destructive_target" });

    const destructiveEndpoint = {
      ...policy,
      allowedEndpoints: policy.allowedEndpoints.map((endpoint) =>
        endpoint.endpointId === "users-list"
          ? { ...endpoint, safety: "destructive" as const }
          : endpoint
      ),
    };
    expect(evaluateAgentToolPolicy("run_test_cases", {
      backendId: "backend-a", suiteId: null,
      targets: [{ testCaseId: "test-read", endpointId: "users-list", method: "GET" }],
      maxRequests: 1,
    }, destructiveEndpoint, 0)).toMatchObject({ outcome: "denied", code: "destructive_target" });
  });

  it("rejects partial suite target sets", () => {
    const multiSuite = {
      ...policy,
      allowedSuites: [{ suiteId: "suite-a", testCaseIds: ["test-read", "test-write"] }],
    };
    expect(evaluateAgentToolPolicy("run_test_cases", {
      backendId: "backend-a", suiteId: "suite-a",
      targets: [{ testCaseId: "test-read", endpointId: "users-list", method: "GET" }],
      maxRequests: 1,
    }, multiSuite, 0)).toMatchObject({ outcome: "denied", code: "suite_scope" });
  });
});
