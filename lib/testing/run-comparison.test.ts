import { describe, expect, test } from "vitest";
import { approveRunBaseline } from "./baselines";
import { assertionResult, caseResult, testRun } from "./analytics-test-fixtures";
import { compareApiTestRuns } from "./run-comparison";

describe("compareApiTestRuns", () => {
  test("classifies regressions, fixes, unchanged failures, added, and removed cases", () => {
    const baseline = testRun("baseline", [
      caseResult("regressed", "passed"),
      caseResult("fixed", "failed"),
      caseResult("still-failing", "failed"),
      caseResult("removed", "passed"),
    ]);
    const current = testRun("current", [
      caseResult("regressed", "failed"),
      caseResult("fixed", "passed"),
      caseResult("still-failing", "error"),
      caseResult("added", "passed"),
    ]);

    const comparison = compareApiTestRuns(baseline, current);

    expect(comparison.cases.map(({ testCaseId, classification }) => [
      testCaseId,
      classification,
    ])).toEqual([
      ["added", "added"],
      ["fixed", "fix"],
      ["regressed", "new-regression"],
      ["removed", "removed"],
      ["still-failing", "unchanged-failure"],
    ]);
    expect(comparison.summary).toMatchObject({
      newRegressions: 1,
      fixes: 1,
      unchangedFailures: 1,
      added: 1,
      removed: 1,
    });
    expect(JSON.parse(JSON.stringify(comparison))).toEqual(comparison);
  });

  test("reports assertion, HTTP status, latency, and payload deltas with thresholds", () => {
    const baselineCase = caseResult("case", "passed", {
      durationMs: 100,
      responseStatus: 200,
      responseBody: { value: "small" },
      assertions: [assertionResult("kept", true), assertionResult("removed", true)],
    });
    const currentCase = caseResult("case", "failed", {
      durationMs: 130,
      responseStatus: 503,
      responseBody: { value: "a much larger payload" },
      assertions: [assertionResult("kept", false), assertionResult("added", false)],
    });

    const [result] = compareApiTestRuns(
      testRun("before", [baselineCase]),
      testRun("after", [currentCase]),
      {
        latency: { absolute: 20, relativeBasisPoints: 2_000 },
        payloadBytes: { absolute: 5 },
      }
    ).cases;

    expect(result.responseStatus).toEqual({ before: 200, after: 503, changed: true });
    expect(result.latency).toMatchObject({
      before: 100,
      after: 130,
      delta: 30,
      relativeBasisPoints: 3_000,
      classification: "regressed",
      thresholdExceeded: true,
    });
    expect(result.payloadBytes?.delta).toBeGreaterThan(5);
    expect(result.payloadBytes?.classification).toBe("regressed");
    expect(result.assertions.map(({ assertionId, classification }) => [
      assertionId,
      classification,
    ])).toEqual([
      ["added", "added"],
      ["kept", "new-regression"],
      ["removed", "removed"],
    ]);
  });

  test("handles missing metrics and zero baselines without non-finite numbers", () => {
    const before = caseResult("case", "passed", { durationMs: 0 });
    const after = caseResult("case", "passed", { durationMs: 5 });
    const [result] = compareApiTestRuns(
      testRun("before", [before]),
      testRun("after", [after]),
      { latency: { absolute: 1, relativeBasisPoints: 100 } }
    ).cases;

    expect(result.latency).toMatchObject({
      relativeBasisPoints: null,
      classification: "regressed",
    });
    expect(JSON.stringify(result)).not.toMatch(/Infinity|NaN/);
  });

  test("does not call skipped transitions fixes or regressions and normalizes invalid metrics", () => {
    const before = caseResult("case", "failed", { durationMs: Number.NaN });
    const after = caseResult("case", "skipped", { durationMs: 5 });
    const comparison = compareApiTestRuns(
      testRun("before", [before]),
      testRun("after", [after]),
      { latency: { absolute: Number.POSITIVE_INFINITY } }
    );

    expect(comparison.cases[0]).toMatchObject({
      classification: "status-change",
      latency: null,
    });
    expect(comparison.thresholds).toEqual({ latency: {} });
    expect(JSON.stringify(comparison)).not.toMatch(/Infinity|NaN/);
  });
});

describe("approveRunBaseline", () => {
  test("pins a detached immutable snapshot with approval metadata", () => {
    const run = testRun("accepted", [caseResult("case", "passed")]);
    const baseline = approveRunBaseline(run, {
      baselineId: "baseline-1",
      approvedBy: "reviewer@example.com",
      approvedAt: "2026-07-22T12:00:00.000Z",
      reason: "Release candidate accepted",
      source: "manual",
    });

    run.results[0].testCaseName = "mutated historical run";
    expect(baseline).toMatchObject({
      id: "baseline-1",
      runId: "accepted",
      schemaVersion: 1,
      approval: {
        approvedBy: "reviewer@example.com",
        reason: "Release candidate accepted",
      },
    });
    expect(baseline.snapshot.results[0].testCaseName).toBe("Case case");
    expect(Object.isFrozen(baseline.snapshot.results[0])).toBe(true);
    expect(JSON.parse(JSON.stringify(baseline))).toEqual(baseline);
  });
});
