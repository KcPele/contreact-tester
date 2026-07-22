import { describe, expect, test, vi } from "vitest";
import type { ApiTestCase, TestRequestRecord, TestResponseRecord } from "./types";
import {
  runTestBatch,
  runTestCase,
  type RequestExecutor,
  type RunnerDependencies,
} from "./runner";
import type { TestProgressEvent } from "./progress";

const request: TestRequestRecord = { method: "GET", url: "/resource", headers: {} };

function response(status: number, durationMs = 5): TestResponseRecord {
  return { status, headers: {}, body: { status }, durationMs };
}

function testCase(id: string, expectedStatus = 200): ApiTestCase {
  return {
    id,
    endpointId: `endpoint-${id}`,
    name: `Case ${id}`,
    enabled: true,
    requestVariant: "default",
    assertions: [
      {
        id: `${id}-status`,
        kind: "status-equals",
        label: "Expected status",
        enabled: true,
        expected: expectedStatus,
      },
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
    createId: () => `id-${++id}`,
    now: () => new Date(Date.UTC(2026, 6, 22, 0, 0, 0, tick++)),
  };
}

describe("progress events", () => {
  test("emits typed run and case queued/running/completed/skipped events", async () => {
    const events: TestProgressEvent[] = [];
    const disabled = { ...testCase("disabled"), enabled: false };
    const executor: RequestExecutor = async () => ({ request, response: response(200) });

    await runTestBatch(
      {
        backendId: "backend",
        name: "Progress",
        trigger: "manual",
        testCases: [testCase("one"), disabled],
        stopOnFailure: false,
      },
      executor,
      dependencies(),
      { onProgress: (event) => events.push(event) }
    );

    expect(events.map((event) => `${event.scope}:${event.state}`)).toEqual([
      "run:queued",
      "run:running",
      "case:queued",
      "case:running",
      "case:completed",
      "case:queued",
      "case:skipped",
      "run:completed",
    ]);
    expect(events.at(-1)).toMatchObject({ scope: "run", state: "completed", status: "passed" });
    expect(events.every(Object.isFrozen)).toBe(true);
  });
});

describe("retry policy", () => {
  test("retries transport errors and retains redacted attempt metadata", async () => {
    let calls = 0;
    const executor: RequestExecutor = async () => {
      calls += 1;
      if (calls === 1) throw new Error("offline raw-secret");
      return { request, response: response(200, 7) };
    };

    const result = await runTestCase(
      { testCase: testCase("retry"), endpointId: "endpoint-retry" },
      executor,
      dependencies(),
      {
        retry: { maxAttempts: 2, retryTransport: true },
        evidence: { secretValues: ["raw-secret"] },
      }
    );

    expect(calls).toBe(2);
    expect(result).toMatchObject({ status: "passed", attemptCount: 2, durationMs: 8 });
    expect(result.attempts).toEqual([
      expect.objectContaining({ attempt: 1, outcome: "transport-error", error: "offline [REDACTED]" }),
      expect.objectContaining({ attempt: 2, outcome: "response", statusCode: 200, durationMs: 7 }),
    ]);
  });

  test("retries only explicitly selected HTTP statuses, not assertion failures", async () => {
    const statuses = [503, 200];
    const executor = vi.fn<RequestExecutor>(async () => ({
      request,
      response: response(statuses.shift() ?? 200),
    }));
    const retried = await runTestCase(
      { testCase: testCase("status"), endpointId: "endpoint-status" },
      executor,
      dependencies(),
      { retry: { maxAttempts: 2, retryStatuses: [503] } }
    );
    expect(retried.status).toBe("passed");
    expect(executor).toHaveBeenCalledTimes(2);

    executor.mockClear();
    const assertionFailure = await runTestCase(
      { testCase: testCase("assertion"), endpointId: "endpoint-assertion" },
      async () => ({ request, response: response(500) }),
      dependencies(),
      { retry: { maxAttempts: 3 } }
    );
    expect(assertionFailure).toMatchObject({ status: "failed", attemptCount: 1 });
  });

  test("retries timeouts without leaving attempt timers behind", async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const executor: RequestExecutor = async () => {
        calls += 1;
        return calls === 1
          ? new Promise<never>(() => undefined)
          : { request, response: response(200) };
      };
      const pending = runTestCase(
        { testCase: testCase("timeout-retry"), endpointId: "endpoint-timeout" },
        executor,
        dependencies(),
        { timeoutMs: 10, retry: { maxAttempts: 2, retryTimeout: true } }
      );
      await vi.advanceTimersByTimeAsync(10);
      const result = await pending;
      expect(result).toMatchObject({ status: "passed", attemptCount: 2 });
      expect(result.attempts?.[0]).toMatchObject({ outcome: "timeout" });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test("cancellation during retry delay stops further attempts and clears the timer", async () => {
    vi.useFakeTimers();
    try {
      const controller = new AbortController();
      const executor = vi.fn<RequestExecutor>(async () => {
        throw new Error("offline");
      });
      const pending = runTestCase(
        { testCase: testCase("retry-cancel"), endpointId: "endpoint-retry" },
        executor,
        dependencies(),
        {
          signal: controller.signal,
          retry: { maxAttempts: 3, retryTransport: true, delayMs: 100 },
        }
      );
      await Promise.resolve();
      controller.abort();
      const result = await pending;
      expect(result).toMatchObject({ status: "error", errorCode: "canceled" });
      expect(executor).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
