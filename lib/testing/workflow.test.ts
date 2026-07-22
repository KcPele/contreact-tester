import { describe, expect, test, vi } from "vitest";
import type { ApiTestCase, TestRequestRecord, TestResponseRecord } from "./types";
import type { RequestExecutor, RunnerDependencies } from "./runner";
import { runTestWorkflow } from "./workflow";

const request: TestRequestRecord = { method: "GET", url: "/workflow", headers: {} };

function response(status: number, body: unknown = {}): TestResponseRecord {
  return { status, headers: {}, body, durationMs: 2 };
}

function testCase(id: string, expectedStatus = 200): ApiTestCase {
  return {
    id,
    endpointId: `endpoint-${id}`,
    name: id,
    enabled: true,
    requestVariant: "default",
    assertions: [
      { id: `${id}-status`, kind: "status-equals", label: "status", enabled: true, expected: expectedStatus },
    ],
    source: "manual",
    createdAt: "2026-07-22T00:00:00.000Z",
    updatedAt: "2026-07-22T00:00:00.000Z",
  };
}

function dependencies(): RunnerDependencies {
  let id = 0;
  let tick = 0;
  return {
    createId: () => `workflow-${++id}`,
    now: () => new Date(Date.UTC(2026, 6, 22, 0, 0, 0, tick++)),
  };
}

describe("runTestWorkflow", () => {
  test("passes extracted setup variables to later cases and redacts stored extraction evidence", async () => {
    const executor: RequestExecutor = async ({ testCase: current }, context) => {
      if (current.id === "setup") {
        return { request, response: response(200, { token: "raw-token" }) };
      }
      expect(context.variables.authToken).toMatchObject({ value: "raw-token", secret: true });
      return { request, response: response(200) };
    };

    const outcome = await runTestWorkflow(
      {
        backendId: "backend",
        name: "Extraction workflow",
        trigger: "manual",
        stopOnFailure: true,
        cases: [
          {
            phase: "setup",
            testCase: testCase("setup"),
            extractions: [
              {
                id: "token",
                variable: "authToken",
                source: { kind: "body", path: "token" },
                valueType: "string",
              },
            ],
          },
          { phase: "test", testCase: testCase("main") },
        ],
      },
      executor,
      dependencies()
    );

    expect(outcome.run.status).toBe("passed");
    expect(outcome.variables.authToken.value).toBe("raw-token");
    expect(JSON.stringify(outcome.run)).not.toContain("raw-token");
    expect(outcome.run.results[0]).toMatchObject({
      phase: "setup",
      extractionResults: [
        expect.objectContaining({ success: true, value: "[REDACTED]", secret: true }),
      ],
    });
  });

  test("attempts teardown after failure and skips remaining main cases", async () => {
    const order: string[] = [];
    const executor: RequestExecutor = async ({ testCase: current }) => {
      order.push(current.id);
      return { request, response: response(current.id === "failing" ? 500 : 200) };
    };
    const outcome = await runTestWorkflow(
      {
        backendId: "backend",
        name: "Cleanup",
        trigger: "ci",
        stopOnFailure: true,
        cases: [
          { phase: "setup", testCase: testCase("setup") },
          { phase: "test", testCase: testCase("failing") },
          { phase: "test", testCase: testCase("not-run") },
          { phase: "teardown", testCase: testCase("cleanup") },
        ],
      },
      executor,
      dependencies()
    );
    expect(order).toEqual(["setup", "failing", "cleanup"]);
    expect(outcome.run.results.map((result) => [result.phase, result.status])).toEqual([
      ["setup", "passed"],
      ["test", "failed"],
      ["test", "skipped"],
      ["teardown", "passed"],
    ]);
    expect(outcome.run.status).toBe("failed");
  });

  test("runs only safe teardown after external cancellation", async () => {
    const controller = new AbortController();
    const order: string[] = [];
    const executor = vi.fn<RequestExecutor>(async ({ testCase: current }) => {
      order.push(current.id);
      if (current.id === "main") {
        controller.abort();
        return new Promise<never>(() => undefined);
      }
      return { request, response: response(200) };
    });

    const outcome = await runTestWorkflow(
      {
        backendId: "backend",
        name: "Canceled cleanup",
        trigger: "manual",
        stopOnFailure: false,
        cases: [
          { phase: "test", testCase: testCase("main") },
          { phase: "test", testCase: testCase("not-run") },
          { phase: "teardown", testCase: testCase("unsafe") },
          { phase: "teardown", testCase: testCase("safe"), safeAfterCancellation: true },
        ],
      },
      executor,
      dependencies(),
      { signal: controller.signal }
    );

    expect(order).toEqual(["main", "safe"]);
    expect(outcome.run.status).toBe("canceled");
    expect(outcome.run.results.map((result) => [result.testCaseId, result.status])).toEqual([
      ["main", "error"],
      ["not-run", "skipped"],
      ["unsafe", "skipped"],
      ["safe", "passed"],
    ]);
  });
});
