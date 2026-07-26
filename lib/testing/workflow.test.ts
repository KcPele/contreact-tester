import { describe, expect, test, vi } from "vitest";
import type { ApiTestCase, TestRequestRecord, TestResponseRecord } from "./types";
import type { RequestExecutor, RunnerDependencies } from "./runner";
import { runTestWorkflow } from "./workflow";
import type { TestProgressEvent } from "./progress";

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
  test("runs every iteration in phase order and records stable iteration progress", async () => {
    const order: string[] = [];
    const progress: TestProgressEvent[] = [];
    const outcome = await runTestWorkflow(
      {
        backendId: "backend",
        workflowId: "workflow-definition",
        environmentId: "env",
        dataTableId: "table",
        name: "Rows",
        trigger: "manual",
        stopOnFailure: false,
        iterations: ["row-one", "row-two"].map((rowId) => ({
          id: `iteration-${rowId}`,
          rowId,
          environment: { host: "example.test" },
          data: { user: rowId },
          cases: [
            { stepId: "setup-step", phase: "setup", testCase: testCase("setup") },
            { stepId: "test-step", phase: "test", testCase: testCase("main") },
            { stepId: "teardown-step", phase: "teardown", testCase: testCase("cleanup") },
          ],
        })),
      },
      async ({ testCase: current }, context) => {
        order.push(`${context.iterationId}:${current.id}`);
        return { request, response: response(200) };
      },
      dependencies(),
      { onProgress: (event) => progress.push(event) }
    );

    expect(order).toEqual([
      "iteration-row-one:setup", "iteration-row-one:main", "iteration-row-one:cleanup",
      "iteration-row-two:setup", "iteration-row-two:main", "iteration-row-two:cleanup",
    ]);
    expect(outcome.run).toMatchObject({ workflowId: "workflow-definition", environmentId: "env", dataTableId: "table", total: 6 });
    expect(outcome.run.results.map((result) => [result.iterationId, result.dataRowId, result.phase])).toEqual([
      ["iteration-row-one", "row-one", "setup"],
      ["iteration-row-one", "row-one", "test"],
      ["iteration-row-one", "row-one", "teardown"],
      ["iteration-row-two", "row-two", "setup"],
      ["iteration-row-two", "row-two", "test"],
      ["iteration-row-two", "row-two", "teardown"],
    ]);
    expect(progress.filter((event) => event.scope === "case" && event.state === "queued").map((event) => {
      if (event.scope !== "case") return [];
      return [event.caseIndex, event.iterationId];
    })).toEqual([
      [0, "iteration-row-one"], [1, "iteration-row-one"], [2, "iteration-row-one"],
      [3, "iteration-row-two"], [4, "iteration-row-two"], [5, "iteration-row-two"],
    ]);
  });

  test("records disabled and false-condition steps as deterministic skips", async () => {
    const executor = vi.fn<RequestExecutor>(async () => ({ request, response: response(200) }));
    const outcome = await runTestWorkflow(
      {
        backendId: "backend",
        name: "Conditions",
        trigger: "manual",
        stopOnFailure: false,
        iterations: [{
          id: "iteration",
          environment: { region: "west" },
          data: { enabled: "no" },
          cases: [
            { stepId: "disabled", phase: "setup", enabled: false, testCase: testCase("disabled") },
            {
              stepId: "condition",
              phase: "test",
              testCase: testCase("condition"),
              conditions: [{ id: "region", source: "environment", name: "region", operator: "equals", expected: "east" }],
            },
          ],
        }],
      },
      executor,
      dependencies()
    );
    expect(executor).not.toHaveBeenCalled();
    expect(outcome.run.results.map((result) => [result.stepId, result.status, result.error])).toEqual([
      ["disabled", "skipped", "Workflow step is disabled"],
      ["condition", "skipped", "Condition did not match: Comparison did not match"],
    ]);
  });

  test("stop-on-failure skips later-row setup and tests but retains teardown", async () => {
    const order: string[] = [];
    const outcome = await runTestWorkflow(
      {
        backendId: "backend",
        name: "Stop rows",
        trigger: "manual",
        stopOnFailure: true,
        iterations: ["one", "two"].map((id) => ({
          id,
          cases: [
            { phase: "setup", testCase: testCase(`setup-${id}`) },
            { phase: "test", testCase: testCase(`test-${id}`) },
            { phase: "teardown", testCase: testCase(`teardown-${id}`) },
          ],
        })),
      },
      async ({ testCase: current }) => {
        order.push(current.id);
        return {
          request,
          response: response(current.id === "test-one" ? 500 : 200),
        };
      },
      dependencies()
    );
    expect(order).toEqual(["setup-one", "test-one", "teardown-one", "teardown-two"]);
    expect(outcome.run.results.map((item) => item.status)).toEqual([
      "passed", "failed", "passed", "skipped", "skipped", "passed",
    ]);
  });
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

  test("skips remaining setup and tests after setup failure but still tears down", async () => {
    const order: string[] = [];
    const outcome = await runTestWorkflow(
      {
        backendId: "backend",
        name: "Setup failure",
        trigger: "manual",
        stopOnFailure: false,
        cases: [
          { phase: "setup", testCase: testCase("bad-setup") },
          { phase: "setup", testCase: testCase("later-setup") },
          { phase: "test", testCase: testCase("main") },
          { phase: "teardown", testCase: testCase("cleanup") },
        ],
      },
      async ({ testCase: current }) => {
        order.push(current.id);
        return { request, response: response(current.id === "bad-setup" ? 500 : 200) };
      },
      dependencies()
    );
    expect(order).toEqual(["bad-setup", "cleanup"]);
    expect(outcome.run.results.map((item) => item.status)).toEqual([
      "failed", "skipped", "skipped", "passed",
    ]);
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
