import { describe, expect, test, vi } from "vitest";
import type {
  ApiAssertion,
  ApiTestCase,
  ExecutableApiTestCase,
  TestRequestRecord,
  TestResponseRecord,
} from "./types";
import {
  runTestBatch,
  runTestCase,
  TestCanceledError,
  TestTimeoutError,
  type RequestExecutor,
} from "./runner";
import { RequestMaterializationError } from "./request-variants";

const request: TestRequestRecord = {
  method: "GET",
  url: "https://redacted.example/users",
  headers: { authorization: "[REDACTED]" },
};

function testCase(id: string, expectedStatus = 200): ApiTestCase<ApiAssertion> {
  const statusAssertion: ApiAssertion = {
    id: `${id}-status`,
    kind: "status-equals",
    label: "Expected status",
    enabled: true,
    expected: expectedStatus,
  };
  return {
    id,
    endpointId: `endpoint-${id}`,
    name: `Case ${id}`,
    enabled: true,
    requestVariant: "default",
    assertions: [statusAssertion],
    source: "manual",
    createdAt: "2026-07-22T00:00:00.000Z",
    updatedAt: "2026-07-22T00:00:00.000Z",
  };
}

function response(status: number, durationMs: number): TestResponseRecord {
  return { status, headers: {}, body: { ok: status === 200 }, durationMs };
}

function dependencies() {
  let id = 0;
  let tick = 0;
  return {
    createId: () => `run-id-${++id}`,
    now: () => new Date(Date.UTC(2026, 6, 22, 0, 0, 0, tick++)),
  };
}

describe("runTestCase", () => {
  test("evaluates an executed request and snapshots redacted evidence", async () => {
    const redactedResponse = response(200, 37);
    const executor: RequestExecutor = vi.fn(async () => ({
      request,
      response: redactedResponse,
    }));

    const result = await runTestCase(
      { testCase: testCase("one"), endpointId: "endpoint-one" },
      executor,
      dependencies()
    );

    expect(result).toMatchObject({
      status: "passed",
      durationMs: 37,
      testCaseId: "one",
      endpointId: "endpoint-one",
      request: { headers: { authorization: "[REDACTED]" } },
    });
    expect(result.assertionResults).toHaveLength(1);

    redactedResponse.body = { changed: true };
    expect(result.response?.body).toEqual({ ok: true });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.response?.body)).toBe(true);
  });

  test("executes declarative advanced assertions through the runner contract", async () => {
    const definition: ExecutableApiTestCase = {
      ...testCase("advanced"),
      assertions: [{
        id: "advanced-class",
        kind: "status-class",
        label: "Successful status class",
        enabled: true,
        config: { class: 2 },
      }],
    };
    const result = await runTestCase(
      { testCase: definition, endpointId: definition.endpointId },
      async () => ({ request, response: response(204, 5) }),
      dependencies()
    );
    expect(result).toMatchObject({
      status: "passed",
      assertionResults: [{ kind: "status-class", passed: true }],
    });
  });

  test("classifies thrown transport failures as error results", async () => {
    const executor: RequestExecutor = async () => {
      throw new Error("connection refused");
    };

    const result = await runTestCase(
      { testCase: testCase("error"), endpointId: "endpoint-error" },
      executor,
      dependencies()
    );

    expect(result).toMatchObject({
      status: "error",
      durationMs: 1,
      assertionResults: [],
      error: "connection refused",
    });
  });

  test("classifies request materialization failures as non-retryable configuration errors", async () => {
    const executor = vi.fn<RequestExecutor>(async () => {
      throw new RequestMaterializationError("Mutation target is stale");
    });
    const result = await runTestCase(
      { testCase: testCase("mutation-config"), endpointId: "endpoint-mutation-config" },
      executor,
      dependencies(),
      { retry: { maxAttempts: 3, retryTransport: true } }
    );
    expect(executor).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      status: "error",
      errorCode: "configuration",
      error: "Mutation target is stale",
      attempts: [{ outcome: "transport-error" }],
    });
  });

  test.each([
    ["zero assertions", []],
    [
      "all assertions disabled",
      [
        {
          id: "disabled-status",
          kind: "status-equals" as const,
          label: "Disabled status",
          enabled: false,
          expected: 200,
        },
      ],
    ],
  ])("rejects a test case with %s", async (_label, assertions) => {
    const definition = { ...testCase("invalid"), assertions };
    const executor = vi.fn<RequestExecutor>();

    const result = await runTestCase(
      { testCase: definition, endpointId: definition.endpointId },
      executor,
      dependencies()
    );

    expect(executor).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      status: "error",
      durationMs: 0,
      assertionResults: [],
      error: "Test case has no enabled assertions",
    });
  });

  test("snapshots the test definition before awaiting execution", async () => {
    const definition = testCase("stable");
    const executor: RequestExecutor = async () => {
      definition.id = "edited";
      definition.name = "Edited while running";
      definition.assertions[0].expected = 500;
      return { request, response: response(200, 3) };
    };

    const result = await runTestCase(
      { testCase: definition, endpointId: definition.endpointId },
      executor,
      dependencies()
    );

    expect(result).toMatchObject({
      testCaseId: "stable",
      testCaseName: "Case stable",
      status: "passed",
    });
  });

  test("redacts and bounds raw executor evidence before snapshotting", async () => {
    const definition = testCase("raw");
    definition.name = "Case raw-secret";
    definition.assertions.push({
      id: "raw-token",
      kind: "body-path-equals",
      label: "raw-secret assertion",
      enabled: true,
      path: "token",
      expected: "raw-secret",
    });
    const executor: RequestExecutor = async () => ({
      request: {
        method: "raw-secret",
        url: "https://user:raw-secret@example.com?token=raw-secret",
        headers: { Authorization: "Bearer raw-secret" },
        body: JSON.stringify({ password: "raw-secret", padding: "x".repeat(100) }),
      },
      response: {
        status: 200,
        headers: { "set-cookie": "session=raw-secret" },
        body: { token: "raw-secret", padding: "x".repeat(100) },
        durationMs: 5,
      },
    });

    const result = await runTestCase(
      { testCase: definition, endpointId: "endpoint-raw" },
      executor,
      dependencies(),
      { evidence: { secretValues: ["raw-secret"], maxBodyBytes: 48 } }
    );

    const persisted = JSON.stringify(result);
    expect(persisted).not.toContain("raw-secret");
    expect(result.request?.truncation?.body).toBeDefined();
    expect(result.response?.truncation?.body).toBeDefined();
    expect(result.assertionResults[1]).toMatchObject({
      expected: "[REDACTED]",
      actual: "[REDACTED]",
    });
  });

  test("redacts secrets from thrown transport errors", async () => {
    const executor: RequestExecutor = async () => {
      throw new Error("Connection failed with raw-secret");
    };
    const result = await runTestCase(
      { testCase: testCase("secret-error"), endpointId: "endpoint-error" },
      executor,
      dependencies(),
      { evidence: { secretValues: ["raw-secret"] } }
    );

    expect(result.error).toBe("Connection failed with [REDACTED]");
  });
});

describe("runTestCase execution controls", () => {
  test("times out with a typed error, aborts execution, and clears its timer", async () => {
    vi.useFakeTimers();
    try {
      let executionSignal: AbortSignal | undefined;
      const executor: RequestExecutor = async (_input, context) => {
        executionSignal = context.signal;
        return new Promise<never>(() => undefined);
      };

      const pending = runTestCase(
        { testCase: testCase("timeout"), endpointId: "endpoint-timeout" },
        executor,
        dependencies(),
        { timeoutMs: 25 }
      );
      await vi.advanceTimersByTimeAsync(25);
      const result = await pending;

      expect(result).toMatchObject({
        status: "error",
        errorCode: "timeout",
        error: "Request timed out after 25 ms",
      });
      expect(executionSignal?.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
      expect(new TestTimeoutError(25)).toMatchObject({ code: "timeout" });
    } finally {
      vi.useRealTimers();
    }
  });

  test("supports external cancellation with a typed error and no dangling timer", async () => {
    vi.useFakeTimers();
    try {
      const controller = new AbortController();
      const executor: RequestExecutor = async () =>
        new Promise<never>(() => undefined);
      const pending = runTestCase(
        { testCase: testCase("cancel"), endpointId: "endpoint-cancel" },
        executor,
        dependencies(),
        { timeoutMs: 500, signal: controller.signal }
      );

      controller.abort("User canceled");
      const result = await pending;

      expect(result).toMatchObject({
        status: "error",
        errorCode: "canceled",
        error: "Request was canceled",
      });
      expect(vi.getTimerCount()).toBe(0);
      expect(new TestCanceledError()).toMatchObject({ code: "canceled" });
    } finally {
      vi.useRealTimers();
    }
  });

  test("clears the timeout after successful execution", async () => {
    vi.useFakeTimers();
    try {
      const executor: RequestExecutor = async () => ({ request, response: response(200, 2) });
      const result = await runTestCase(
        { testCase: testCase("quick"), endpointId: "endpoint-quick" },
        executor,
        dependencies(),
        { timeoutMs: 100 }
      );
      expect(result.status).toBe("passed");
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("runTestBatch", () => {
  test("runs cases sequentially and aggregates exact summary counts", async () => {
    const order: string[] = [];
    let active = 0;
    const executor: RequestExecutor = async ({ testCase: current }) => {
      expect(active).toBe(0);
      active += 1;
      order.push(current.id);
      await Promise.resolve();
      active -= 1;
      if (current.id === "error") throw new Error("offline");
      return {
        request,
        response: response(current.id === "failed" ? 500 : 200, 10),
      };
    };
    const disabled = { ...testCase("disabled"), enabled: false };

    const run = await runTestBatch(
      {
        backendId: "backend-1",
        name: "All API tests",
        trigger: "manual",
        testCases: [testCase("passed"), testCase("failed"), testCase("error"), disabled],
        stopOnFailure: false,
      },
      executor,
      dependencies()
    );

    expect(order).toEqual(["passed", "failed", "error"]);
    expect(run).toMatchObject({
      status: "failed",
      total: 4,
      passed: 1,
      failed: 1,
      errors: 1,
      skipped: 1,
      durationMs: 21,
    });
    expect(run.results.map((result) => result.status)).toEqual([
      "passed",
      "failed",
      "error",
      "skipped",
    ]);
    expect(Object.isFrozen(run.results)).toBe(true);
  });

  test("stops after the first failure and records remaining cases as skipped", async () => {
    const executor = vi.fn<RequestExecutor>(async ({ testCase: current }) => ({
      request,
      response: response(current.id === "first" ? 500 : 200, 5),
    }));

    const run = await runTestBatch(
      {
        backendId: "backend-1",
        name: "Stop early",
        trigger: "ci",
        testCases: [testCase("first"), testCase("second"), testCase("third")],
        stopOnFailure: true,
      },
      executor,
      dependencies()
    );

    expect(executor).toHaveBeenCalledTimes(1);
    expect(run.results.map((result) => result.status)).toEqual([
      "failed",
      "skipped",
      "skipped",
    ]);
    expect(run).toMatchObject({ total: 3, failed: 1, skipped: 2, durationMs: 5 });
  });

  test("snapshots the batch before awaiting the first case", async () => {
    const definitions = [testCase("first"), testCase("second")];
    const executor: RequestExecutor = async () => {
      definitions.splice(1);
      return { request, response: response(200, 2) };
    };

    const run = await runTestBatch(
      {
        backendId: "backend-1",
        name: "Stable batch",
        trigger: "manual",
        testCases: definitions,
        stopOnFailure: false,
      },
      executor,
      dependencies()
    );

    expect(run.results.map((result) => result.testCaseId)).toEqual([
      "first",
      "second",
    ]);
  });

  test("marks a canceled batch and skips remaining cases", async () => {
    const controller = new AbortController();
    const executor = vi.fn<RequestExecutor>(async () => {
      controller.abort();
      return new Promise<never>(() => undefined);
    });

    const run = await runTestBatch(
      {
        backendId: "backend-1",
        name: "Canceled raw-secret batch",
        trigger: "manual",
        testCases: [testCase("first"), testCase("second")],
        stopOnFailure: false,
      },
      executor,
      dependencies(),
      {
        signal: controller.signal,
        timeoutMs: 100,
        evidence: { secretValues: ["raw-secret"] },
      }
    );

    expect(executor).toHaveBeenCalledTimes(1);
    expect(run).toMatchObject({ status: "canceled", errors: 1, skipped: 1 });
    expect(run.name).toBe("Canceled [REDACTED] batch");
    expect(run.results.map((result) => result.status)).toEqual([
      "error",
      "skipped",
    ]);
  });
});
