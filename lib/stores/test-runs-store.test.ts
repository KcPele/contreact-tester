import { beforeEach, describe, expect, it } from "vitest";
import type { ApiTestRun, TestCaseRunResult } from "@/lib/testing/types";
import { parsePersistedTestRuns } from "./test-runs-schema";
import {
  TEST_RUN_HISTORY_LIMIT,
  filterRunResults,
  selectRunsForBackend,
  summarizeRun,
  useTestRunsStore,
} from "./test-runs-store";

function result(
  id: string,
  status: TestCaseRunResult["status"] = "passed"
): TestCaseRunResult {
  return {
    id,
    testCaseId: `case-${id}`,
    endpointId: "endpoint-1",
    testCaseName: `Case ${id}`,
    status,
    startedAt: "2026-07-22T10:00:00.000Z",
    completedAt: "2026-07-22T10:00:00.025Z",
    durationMs: 25,
    request: {
      method: "GET",
      url: "https://api.example.com/items",
      headers: { Authorization: "Bearer backend-secret", Accept: "application/json" },
    },
    response: {
      status: 200,
      headers: { "set-cookie": "session=also-secret", "content-type": "application/json" },
      body: { nested: { value: "original" } },
      bodyBytes: 31,
      durationMs: 25,
    },
    assertionResults: [
      {
        assertionId: `assertion-${id}`,
        label: "Returns 200",
        kind: "status-equals",
        passed: status === "passed",
        expected: 200,
        actual: status === "passed" ? 200 : 500,
        message: status === "passed" ? "Status matched." : "Expected 200, received 500.",
      },
    ],
  };
}

function run(
  id: string,
  overrides: Partial<ApiTestRun> = {}
): ApiTestRun {
  return {
    id,
    backendId: "backend-1",
    name: `Run ${id}`,
    trigger: "manual",
    status: "passed",
    startedAt: "2026-07-22T10:00:00.000Z",
    completedAt: "2026-07-22T10:00:00.025Z",
    durationMs: 25,
    total: 1,
    passed: 1,
    failed: 0,
    errors: 0,
    skipped: 0,
    results: [result(id)],
    ...overrides,
  };
}

beforeEach(() => {
  useTestRunsStore.setState({ runs: [] });
});

describe("test run history snapshots", () => {
  it("takes a deep, redacted snapshot when a run starts", () => {
    const source = run("one", { status: "running", completedAt: undefined });
    source.results[0].request!.body = JSON.stringify({ apiKey: "body-secret", page: 1 });
    source.results[0].request!.headers["x-api-key"] = "abc";
    source.results[0].response!.body = {
      nested: { value: "original" },
      accessToken: "response-secret",
      opaqueEcho: "backend-secret",
      shortTokenEcho: "abc",
    };
    source.results[0].assertionResults[0].message = "clientSecret=message-secret";
    source.results[0].error = "Request rejected for backend-secret";

    useTestRunsStore.getState().startRun(source);
    source.results[0].response!.body = { nested: { value: "mutated" } };
    source.results[0].request!.headers.Authorization = "Bearer changed-secret";

    const stored = useTestRunsStore.getState().runs[0];
    expect(stored.results[0].request?.body).toBe('{"apiKey":"[REDACTED]","page":1}');
    expect(stored.results[0].response?.body).toEqual({
      nested: { value: "original" },
      accessToken: "[REDACTED]",
      opaqueEcho: "[REDACTED]",
      shortTokenEcho: "[REDACTED]",
    });
    expect(stored.results[0].request?.headers).toEqual({
      Authorization: "[REDACTED]",
      Accept: "application/json",
      "x-api-key": "[REDACTED]",
    });
    expect(stored.results[0].response?.headers["set-cookie"]).toBe("[REDACTED]");
    expect(stored.results[0].assertionResults[0].message).toBe("clientSecret=[REDACTED]");
    expect(stored.results[0].error).toBe("Request rejected for [REDACTED]");
    expect(JSON.stringify(stored)).not.toMatch(/backend-secret|body-secret|response-secret|message-secret|error-secret/);
    expect(() => {
      stored.results[0].testCaseName = "Mutated through the store";
    }).toThrow();
    expect(useTestRunsStore.getState().runs[0].results[0].testCaseName).toBe("Case one");
  });

  it("replaces progress and completion with independent snapshots", () => {
    useTestRunsStore.getState().startRun(run("one", { status: "queued", results: [] }));
    const progress = run("one", { status: "running", passed: 0 });
    useTestRunsStore.getState().replaceRunProgress("one", progress);
    progress.results[0].testCaseName = "Changed after progress";

    expect(useTestRunsStore.getState().runs[0].results[0].testCaseName).toBe("Case one");

    const completed = run("one", { status: "failed", passed: 0, failed: 1 });
    useTestRunsStore.getState().completeRun("one", completed);
    completed.results[0].assertionResults[0].message = "Changed after completion";

    expect(useTestRunsStore.getState().runs[0]).toMatchObject({
      status: "failed",
      passed: 0,
      failed: 1,
    });
    expect(useTestRunsStore.getState().runs[0].results[0].assertionResults[0].message)
      .toBe("Status matched.");
  });

  it("retains only the newest runs", () => {
    for (let index = 0; index <= TEST_RUN_HISTORY_LIMIT; index += 1) {
      useTestRunsStore.getState().startRun(run(String(index)));
    }

    const ids = useTestRunsStore.getState().runs.map(({ id }) => id);
    expect(ids).toHaveLength(TEST_RUN_HISTORY_LIMIT);
    expect(ids[0]).toBe(String(TEST_RUN_HISTORY_LIMIT));
    expect(ids).not.toContain("0");
  });
});

describe("test report helpers", () => {
  it("rejects malformed persisted history at the storage boundary", () => {
    expect(parsePersistedTestRuns([{ id: 42, results: "not-an-array" }])).toEqual([]);
  });

  it("preserves workflow and iteration identity across persisted hydration", () => {
    const workflowRun = run("workflow", {
      workflowId: "workflow-id",
      environmentId: "environment-id",
      dataTableId: "table-id",
      results: [{
        ...result("workflow"),
        phase: "test",
        stepId: "step-id",
        iterationId: "iteration-id",
        dataRowId: "row-id",
        attemptCount: 2,
        attempts: [{
          attempt: 1,
          outcome: "response",
          startedAt: "2026-07-22T10:00:00.000Z",
          completedAt: "2026-07-22T10:00:00.010Z",
          durationMs: 10,
          statusCode: 503,
        }],
        extractionResults: [{
          success: true,
          extractionId: "extract-id",
          variable: "session",
          source: "body:session",
          secret: true,
          value: "[REDACTED]",
        }],
        errorCode: "extraction",
        errorTruncation: { originalBytes: 20, storedBytes: 10 },
      }],
    });
    expect(parsePersistedTestRuns([workflowRun])[0]).toMatchObject({
      workflowId: "workflow-id",
      environmentId: "environment-id",
      dataTableId: "table-id",
      results: [{
        phase: "test",
        stepId: "step-id",
        iterationId: "iteration-id",
        dataRowId: "row-id",
        response: { bodyBytes: 31 },
        attemptCount: 2,
        attempts: [{ attempt: 1, statusCode: 503 }],
        extractionResults: [{ extractionId: "extract-id", value: "[REDACTED]" }],
        errorCode: "extraction",
        errorTruncation: { originalBytes: 20, storedBytes: 10 },
      }],
    });
  });

  it("preserves every supported declarative assertion kind in persisted reports", () => {
    const advancedKinds = [
      "status-class",
      "header-regex",
      "cookie-attribute",
      "body-path-schema",
      "numeric-approx",
      "array-unique",
      "date-freshness",
      "payload-size",
    ] as const;
    const advancedRun = run("advanced", {
      results: [{
        ...result("advanced"),
        assertionResults: advancedKinds.map((kind) => ({
          assertionId: `assertion-${kind}`,
          label: kind,
          kind,
          passed: true,
          message: `${kind} passed`,
        })),
      }],
    });

    expect(parsePersistedTestRuns([advancedRun])[0]?.results[0]?.assertionResults)
      .toEqual(advancedRun.results[0].assertionResults);
  });

  it("summarizes a run and filters individual case results", () => {
    const subject = run("summary", {
      trigger: "ci",
      durationMs: 175,
      total: 4,
      passed: 1,
      failed: 1,
      errors: 1,
      skipped: 1,
      results: [
        result("pass", "passed"),
        result("fail", "failed"),
        result("error", "error"),
        result("skip", "skipped"),
      ],
    });

    expect(summarizeRun(subject)).toEqual({
      total: 4,
      passed: 1,
      failed: 1,
      errors: 1,
      skipped: 1,
      durationMs: 175,
      trigger: "ci",
    });
    expect(filterRunResults(subject.results, "failed").map(({ id }) => id)).toEqual([
      "fail",
    ]);
    expect(filterRunResults(subject.results, "all")).toHaveLength(4);
  });

  it("selects one backend without mutating input and orders newest first", () => {
    const oldRun = run("old", { startedAt: "2026-07-21T10:00:00.000Z" });
    const otherBackend = run("other", {
      backendId: "backend-2",
      startedAt: "2026-07-23T10:00:00.000Z",
    });
    const newRun = run("new", { startedAt: "2026-07-22T10:00:00.000Z" });
    const source = [oldRun, otherBackend, newRun];

    expect(selectRunsForBackend(source, "backend-1").map(({ id }) => id)).toEqual([
      "new",
      "old",
    ]);
    expect(source.map(({ id }) => id)).toEqual(["old", "other", "new"]);
  });
});

describe("test run history removal", () => {
  it("deletes one report and clears all reports", () => {
    useTestRunsStore.getState().startRun(run("one"));
    useTestRunsStore.getState().startRun(run("two"));
    useTestRunsStore.getState().startRun(run("other", { backendId: "backend-2" }));

    useTestRunsStore.getState().deleteRun("one");
    expect(useTestRunsStore.getState().runs.map(({ id }) => id)).toEqual(["other", "two"]);

    useTestRunsStore.getState().clearRuns("backend-1");
    expect(useTestRunsStore.getState().runs.map(({ id }) => id)).toEqual(["other"]);

    useTestRunsStore.getState().clearRuns();
    expect(useTestRunsStore.getState().runs).toEqual([]);
  });
});
