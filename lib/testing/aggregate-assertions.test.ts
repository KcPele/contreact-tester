import { describe, expect, it } from "vitest";
import {
  aggregateGateFailed,
  evaluateAggregateAssertion,
  evaluateAggregateAssertions,
  nearestRankPercentile,
  type AggregateAssertion,
} from "./aggregate-assertions";
import type { ApiTestRun, TestCaseRunResult } from "./types";

function result(
  overrides: Partial<TestCaseRunResult> & { id: string; status: TestCaseRunResult["status"] }
): TestCaseRunResult {
  return {
    testCaseId: overrides.id,
    endpointId: "endpoint-1",
    testCaseName: overrides.id,
    startedAt: "2026-07-31T00:00:00.000Z",
    completedAt: "2026-07-31T00:00:01.000Z",
    durationMs: 1_000,
    assertionResults: [],
    ...overrides,
  };
}

function withResponse(
  id: string,
  status: TestCaseRunResult["status"],
  durationMs: number,
  endpointId = "endpoint-1"
): TestCaseRunResult {
  return result({
    id,
    status,
    endpointId,
    response: { status: 200, headers: {}, body: null, durationMs },
  });
}

function run(results: TestCaseRunResult[], durationMs = 10_000): ApiTestRun {
  return {
    id: "run-1",
    backendId: "backend-1",
    name: "run",
    trigger: "ci",
    status: "passed",
    startedAt: "2026-07-31T00:00:00.000Z",
    completedAt: "2026-07-31T00:00:10.000Z",
    durationMs,
    total: results.length,
    passed: results.filter((entry) => entry.status === "passed").length,
    failed: results.filter((entry) => entry.status === "failed").length,
    errors: results.filter((entry) => entry.status === "error").length,
    skipped: results.filter((entry) => entry.status === "skipped").length,
    results,
  };
}

function assertion<Kind extends AggregateAssertion["kind"]>(
  kind: Kind,
  config: Extract<AggregateAssertion, { kind: Kind }>["config"],
  overrides: Partial<AggregateAssertion> = {}
): AggregateAssertion {
  return {
    id: `aggregate-${kind}`,
    kind,
    label: kind,
    enabled: true,
    config,
    ...overrides,
  } as AggregateAssertion;
}

describe("nearestRankPercentile", () => {
  it("returns an observed sample rather than an interpolation", () => {
    const samples = [10, 20, 30, 40];
    expect(nearestRankPercentile(samples, 50)).toBe(20);
    expect(nearestRankPercentile(samples, 95)).toBe(40);
    expect(nearestRankPercentile(samples, 99)).toBe(40);
  });

  it("handles a single sample and an empty set", () => {
    expect(nearestRankPercentile([7], 95)).toBe(7);
    expect(nearestRankPercentile([], 95)).toBeUndefined();
  });
});

describe("pass rate and error rate", () => {
  it("measures pass rate in basis points", () => {
    const evaluated = evaluateAggregateAssertion(
      assertion("pass-rate-at-least", { basisPoints: 9_500 }),
      { run: run([withResponse("a", "passed", 10), withResponse("b", "failed", 10)]) }
    );
    expect(evaluated.status).toBe("failed");
    expect(evaluated.actual).toBe(5_000);
  });

  it("excludes quarantined cases so the rate matches the gate", () => {
    const evaluated = evaluateAggregateAssertion(
      assertion("pass-rate-at-least", { basisPoints: 10_000 }),
      {
        run: run([withResponse("a", "passed", 10), withResponse("b", "failed", 10)]),
        excludedCaseIds: ["b"],
      }
    );
    expect(evaluated.status).toBe("passed");
    expect(evaluated.sampleSize).toBe(1);
  });

  it("ignores skipped cases", () => {
    const evaluated = evaluateAggregateAssertion(
      assertion("error-rate-below", { basisPoints: 100 }),
      { run: run([withResponse("a", "passed", 10), result({ id: "b", status: "skipped" })]) }
    );
    expect(evaluated.status).toBe("passed");
    expect(evaluated.sampleSize).toBe(1);
  });

  it("reports not-applicable when nothing in scope ran", () => {
    const evaluated = evaluateAggregateAssertion(
      assertion("pass-rate-at-least", { basisPoints: 9_000 }, {
        scope: { endpointIds: ["endpoint-other"] },
      }),
      { run: run([withResponse("a", "passed", 10)]) }
    );
    expect(evaluated.status).toBe("not-applicable");
    expect(evaluated.actual).toBeUndefined();
  });
});

describe("latency thresholds", () => {
  const latencyRun = run([
    withResponse("a", "passed", 100),
    withResponse("b", "passed", 200),
    withResponse("c", "passed", 5_000),
  ]);

  it("gates on a percentile", () => {
    expect(
      evaluateAggregateAssertion(
        assertion("latency-percentile-under", { percentile: 95, maxMs: 1_000 }),
        { run: latencyRun }
      ).status
    ).toBe("failed");
    expect(
      evaluateAggregateAssertion(
        assertion("latency-percentile-under", { percentile: 50, maxMs: 1_000 }),
        { run: latencyRun }
      ).status
    ).toBe("passed");
  });

  it("gates on the slowest response and the mean", () => {
    expect(
      evaluateAggregateAssertion(assertion("latency-max-under", { maxMs: 4_000 }), {
        run: latencyRun,
      }).actual
    ).toBe(5_000);
    expect(
      evaluateAggregateAssertion(assertion("latency-mean-under", { maxMs: 2_000 }), {
        run: latencyRun,
      }).actual
    ).toBe(1_767);
  });

  it("scopes a budget to named endpoints", () => {
    const scoped = evaluateAggregateAssertion(
      assertion("latency-percentile-under", { percentile: 95, maxMs: 1_000 }, {
        scope: { endpointIds: ["fast"] },
      }),
      {
        run: run([
          withResponse("a", "passed", 5_000, "slow"),
          withResponse("b", "passed", 50, "fast"),
        ]),
      }
    );
    expect(scoped.status).toBe("passed");
    expect(scoped.sampleSize).toBe(1);
  });

  it("is not-applicable when no case produced a response", () => {
    const transportOnly = run([result({ id: "a", status: "error" })]);
    expect(
      evaluateAggregateAssertion(assertion("latency-max-under", { maxMs: 10 }), {
        run: transportOnly,
      }).status
    ).toBe("not-applicable");
  });
});

describe("throughput, duration, and counts", () => {
  it("computes requests per minute from the run duration", () => {
    const evaluated = evaluateAggregateAssertion(
      assertion("throughput-at-least", { requestsPerMinute: 30 }),
      { run: run([withResponse("a", "passed", 10), withResponse("b", "passed", 10)], 10_000) }
    );
    expect(evaluated.actual).toBe(12);
    expect(evaluated.status).toBe("failed");
  });

  it("gates on the run duration", () => {
    expect(
      evaluateAggregateAssertion(assertion("run-duration-under", { maxMs: 5_000 }), {
        run: run([withResponse("a", "passed", 10)], 10_000),
      }).status
    ).toBe("failed");
  });

  it("counts failures and errors together", () => {
    const evaluated = evaluateAggregateAssertion(
      assertion("failure-count-at-most", { count: 1 }),
      { run: run([withResponse("a", "failed", 10), result({ id: "b", status: "error" })]) }
    );
    expect(evaluated.actual).toBe(2);
    expect(evaluated.status).toBe("failed");
  });

  it("is not-applicable when undocumented analysis did not run", () => {
    const withoutAnalysis = evaluateAggregateAssertion(
      assertion("undocumented-findings-at-most", { count: 0 }),
      { run: run([withResponse("a", "passed", 10)]) }
    );
    expect(withoutAnalysis.status).toBe("not-applicable");

    const withAnalysis = evaluateAggregateAssertion(
      assertion("undocumented-findings-at-most", { count: 0 }),
      { run: run([withResponse("a", "passed", 10)]), undocumentedFindingCount: 3 }
    );
    expect(withAnalysis.status).toBe("failed");
    expect(withAnalysis.actual).toBe(3);
  });
});

describe("report", () => {
  it("skips disabled assertions and orders deterministically", () => {
    const report = evaluateAggregateAssertions(
      [
        assertion("run-duration-under", { maxMs: 1 }, { id: "z" }),
        assertion("failure-count-at-most", { count: 0 }, { id: "a", enabled: false }),
        assertion("latency-max-under", { maxMs: 10_000 }, { id: "m" }),
      ],
      { run: run([withResponse("a", "passed", 10)], 500) }
    );
    expect(report.results.map((entry) => entry.assertionId)).toEqual(["m", "z"]);
    expect(report.passed).toBe(1);
    expect(report.failed).toBe(1);
    expect(aggregateGateFailed(report)).toBe(true);
  });

  it("does not fail the gate on an unmeasurable threshold", () => {
    const report = evaluateAggregateAssertions(
      [assertion("undocumented-findings-at-most", { count: 0 })],
      { run: run([withResponse("a", "passed", 10)]) }
    );
    expect(report.notApplicable).toBe(1);
    expect(aggregateGateFailed(report)).toBe(false);
  });
});
