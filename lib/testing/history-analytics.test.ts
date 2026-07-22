import { describe, expect, test } from "vitest";
import { caseResult, testRun } from "./analytics-test-fixtures";
import { aggregateRunHistory, detectFlakyTests } from "./history-analytics";

describe("aggregateRunHistory", () => {
  test("aggregates integer rates and nearest-rank p50/p95 from available case results", () => {
    const history = [
      testRun("old", [
        caseResult("a", "passed", { durationMs: 10 }),
        caseResult("b", "failed", { durationMs: 20 }),
      ], "2026-07-20T00:00:00.000Z"),
      testRun("middle", [
        caseResult("a", "error", { durationMs: 30 }),
        caseResult("b", "skipped", { durationMs: 0 }),
      ], "2026-07-21T00:00:00.000Z"),
      testRun("new", [
        caseResult("a", "passed", { durationMs: 40 }),
      ], "2026-07-22T00:00:00.000Z"),
    ];

    const trend = aggregateRunHistory(history);

    expect(trend).toMatchObject({
      runCount: 3,
      evaluatedCaseCount: 4,
      passRateBasisPoints: 5_000,
      failureRateBasisPoints: 2_500,
      errorRateBasisPoints: 2_500,
      p50DurationMs: 20,
      p95DurationMs: 40,
    });
    expect(trend.points.map((point) => point.runId)).toEqual(["old", "middle", "new"]);
    expect(JSON.parse(JSON.stringify(trend))).toEqual(trend);
  });

  test("uses the newest deterministic window and returns null rates for no evaluated cases", () => {
    const trend = aggregateRunHistory([
      testRun("old", [caseResult("a", "passed")], "2026-07-20T00:00:00.000Z"),
      testRun("new", [caseResult("a", "skipped")], "2026-07-22T00:00:00.000Z"),
    ], { windowSize: 1 });

    expect(trend).toMatchObject({
      runCount: 1,
      evaluatedCaseCount: 0,
      passRateBasisPoints: null,
      p50DurationMs: null,
      p95DurationMs: null,
    });
    expect(trend.points[0].runId).toBe("new");
  });
});

describe("detectFlakyTests", () => {
  test("detects deterministic pass/fail oscillation with confidence and reasons", () => {
    const statuses = ["passed", "failed", "passed", "failed", "passed", "failed"] as const;
    const history = statuses.map((status, index) =>
      testRun(
        `run-${index}`,
        [caseResult("oscillating", status), caseResult("stable", "failed")],
        `2026-07-${String(10 + index).padStart(2, "0")}T00:00:00.000Z`
      )
    );

    const results = detectFlakyTests(history, {
      minimumSamples: 4,
      windowSize: 6,
      minimumTransitions: 2,
      highConfidenceSamples: 6,
    });

    expect(results.find(({ testCaseId }) => testCaseId === "oscillating")).toMatchObject({
      flaky: true,
      samples: 6,
      transitions: 5,
      confidence: "high",
      confidenceBasisPoints: 10_000,
    });
    expect(results.find(({ testCaseId }) => testCaseId === "stable")).toMatchObject({
      flaky: false,
      confidence: "low",
      reasons: ["No passing observations in the selected window."],
    });
  });

  test("reports insufficient confidence and excludes error/skipped observations", () => {
    const results = detectFlakyTests([
      testRun("one", [caseResult("case", "passed")]),
      testRun("two", [caseResult("case", "error")]),
      testRun("three", [caseResult("case", "skipped")]),
    ], { minimumSamples: 3, windowSize: 5 });

    expect(results[0]).toMatchObject({
      samples: 1,
      flaky: false,
      confidence: "insufficient",
    });
    expect(results[0].reasons[0]).toContain("1 of 3 required");
    expect(results.find(({ testCaseId }) => testCaseId === "error-only")).toBeUndefined();
  });

  test("retains tests with only errors as explicit insufficient evidence", () => {
    const results = detectFlakyTests([
      testRun("one", [caseResult("error-only", "error")]),
      testRun("two", [caseResult("error-only", "skipped")]),
    ], { minimumSamples: 2 });

    expect(results[0]).toMatchObject({
      testCaseId: "error-only",
      samples: 0,
      flaky: false,
      confidence: "insufficient",
    });
  });
});
