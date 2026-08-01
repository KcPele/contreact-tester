import { describe, expect, it, vi } from "vitest";
import type { ApiTestCase, TestCaseRunResult } from "../types";
import { runPerformanceProfile } from "./executor";
import {
  iterationsPerUser,
  userStartOffsets,
  validatePerformanceProfile,
  type PerformanceProfile,
} from "./profile";
import {
  MEANINGFUL_TAIL_SAMPLES,
  buildPerformanceReport,
  formatPerformanceReport,
  summarizeLatency,
} from "./report";

function profile(overrides: Partial<PerformanceProfile> = {}): PerformanceProfile {
  return {
    id: "profile-1",
    name: "baseline",
    concurrency: 2,
    iterations: 4,
    rampMs: 0,
    maxDurationMs: 60_000,
    thinkTimeMs: 0,
    ...overrides,
  };
}

function result(durationMs: number, overrides: Partial<TestCaseRunResult> = {}): TestCaseRunResult {
  return {
    id: `result-${durationMs}-${Math.random()}`,
    testCaseId: "case-1",
    endpointId: "endpoint-1",
    testCaseName: "get post",
    status: "passed",
    startedAt: "2026-08-01T00:00:00.000Z",
    completedAt: "2026-08-01T00:00:00.000Z",
    durationMs,
    response: { status: 200, headers: {}, body: null, durationMs },
    assertionResults: [],
    ...overrides,
  };
}

describe("profiles are bounded on purpose", () => {
  it("refuses concurrency beyond the documented ceiling", () => {
    // A tool that lets a laptop launch ten thousand users is one that gets
    // pointed at production by accident.
    expect(validatePerformanceProfile(profile({ concurrency: 500 })).ok).toBe(false);
  });

  it("requires at least one iteration per user", () => {
    const validation = validatePerformanceProfile(profile({ concurrency: 5, iterations: 3 }));
    expect(validation.ok).toBe(false);
    if (validation.ok) return;
    expect(validation.errors[0].message).toContain("at least one iteration");
  });

  it("spreads users across the ramp rather than starting them together", () => {
    expect(userStartOffsets(profile({ concurrency: 3, rampMs: 1_000 }))).toEqual([0, 500, 1_000]);
    expect(userStartOffsets(profile({ concurrency: 3, rampMs: 0 }))).toEqual([0, 0, 0]);
  });

  it("distributes the remainder rather than dropping it", () => {
    const shares = iterationsPerUser(profile({ concurrency: 3, iterations: 10 }));
    expect(shares).toEqual([4, 3, 3]);
    expect(shares.reduce((sum, value) => sum + value, 0)).toBe(10);
  });
});

describe("what the numbers admit", () => {
  it("marks a tail computed from too few samples as not meaningful", () => {
    const few = summarizeLatency([10, 20, 30]);
    expect(few.tailIsMeaningful).toBe(false);
    // p99 of three samples is simply the maximum wearing a label.
    expect(few.p99).toBe(30);

    const many = summarizeLatency(
      Array.from({ length: MEANINGFUL_TAIL_SAMPLES }, (_, index) => index)
    );
    expect(many.tailIsMeaningful).toBe(true);
  });

  it("says so in the formatted report", () => {
    const report = buildPerformanceReport({
      profileName: "smoke",
      results: [result(10), result(20)],
      startedAt: new Date("2026-08-01T00:00:00.000Z"),
      completedAt: new Date("2026-08-01T00:00:01.000Z"),
      abandonedIterations: 0,
    });
    expect(formatPerformanceReport(report)).toContain("treat p95 and p99 as the slowest requests");
  });

  it("computes throughput from wall clock, not summed latency", () => {
    const report = buildPerformanceReport({
      profileName: "smoke",
      results: [result(500), result(500), result(500), result(500)],
      startedAt: new Date("2026-08-01T00:00:00.000Z"),
      completedAt: new Date("2026-08-01T00:00:01.000Z"),
      abandonedIterations: 0,
    });
    // Four concurrent 500ms requests in one second is 4/s, not 2/s.
    expect(report.throughputPerSecond).toBe(4);
  });

  it("reports abandoned iterations rather than quietly truncating", () => {
    const report = buildPerformanceReport({
      profileName: "smoke",
      results: [result(10)],
      startedAt: new Date("2026-08-01T00:00:00.000Z"),
      completedAt: new Date("2026-08-01T00:00:01.000Z"),
      abandonedIterations: 7,
    });
    expect(report.abandonedIterations).toBe(7);
    expect(formatPerformanceReport(report)).toContain("7 iteration(s) abandoned");
  });

  it("ranks endpoints by p95 so the worst is first", () => {
    const report = buildPerformanceReport({
      profileName: "smoke",
      results: [
        result(10, { endpointId: "fast", testCaseName: "fast" }),
        result(900, { endpointId: "slow", testCaseName: "slow" }),
      ],
      startedAt: new Date("2026-08-01T00:00:00.000Z"),
      completedAt: new Date("2026-08-01T00:00:01.000Z"),
      abandonedIterations: 0,
    });
    expect(report.byEndpoint[0].endpointId).toBe("slow");
  });
});

describe("execution", () => {
  const testCase: ApiTestCase = {
    id: "case-1",
    endpointId: "endpoint-1",
    name: "get post",
    enabled: true,
    requestVariant: "default",
    assertions: [
      {
        id: "a-1",
        kind: "status-equals",
        label: "status 200",
        enabled: true,
        config: { status: 200 },
      },
    ],
    source: "manual",
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
  };

  it("runs every requested iteration and evaluates the real assertions", async () => {
    const execute = vi.fn(async () => ({
      request: { method: "GET", url: "/posts/1", headers: {} },
      response: { status: 200, headers: {}, body: { id: 1 }, durationMs: 5 },
    }));

    const outcome = await runPerformanceProfile({
      profile: profile({ concurrency: 2, iterations: 6 }),
      cases: [testCase],
      execute,
      sleep: async () => {},
    });

    expect(execute).toHaveBeenCalledTimes(6);
    expect(outcome.report.requests).toBe(6);
    expect(outcome.results.every((entry) => entry.status === "passed")).toBe(true);
  });

  it("counts a wrong-but-fast response as a failure", async () => {
    // A performance mode that skipped assertions would report a healthy p95 for
    // an endpoint returning the wrong thing.
    const execute = vi.fn(async () => ({
      request: { method: "GET", url: "/posts/1", headers: {} },
      response: { status: 500, headers: {}, body: null, durationMs: 1 },
    }));

    const outcome = await runPerformanceProfile({
      profile: profile({ concurrency: 1, iterations: 3 }),
      cases: [testCase],
      execute,
      sleep: async () => {},
    });
    expect(outcome.report.failures).toBe(3);
    expect(outcome.report.errorRateBasisPoints).toBe(10_000);
  });

  it("stops at the time limit and reports what it abandoned", async () => {
    let clock = Date.parse("2026-08-01T00:00:00.000Z");
    const execute = vi.fn(async () => {
      clock += 400;
      return {
        request: { method: "GET", url: "/posts/1", headers: {} },
        response: { status: 200, headers: {}, body: null, durationMs: 400 },
      };
    });

    const outcome = await runPerformanceProfile({
      profile: profile({ concurrency: 1, iterations: 10, maxDurationMs: 1_000 }),
      cases: [testCase],
      execute,
      now: () => new Date(clock),
      sleep: async () => {},
    });

    expect(outcome.report.requests).toBeLessThan(10);
    expect(outcome.report.abandonedIterations).toBeGreaterThan(0);
  });
});

describe("per-endpoint counts", () => {
  it("counts a failing request once, not twice", () => {
    // A failing case still produces a response, so summing latency samples and
    // failures reported more requests than were ever sent.
    const report = buildPerformanceReport({
      profileName: "smoke",
      results: [
        result(10),
        result(20, { status: "failed" }),
      ],
      startedAt: new Date("2026-08-01T00:00:00.000Z"),
      completedAt: new Date("2026-08-01T00:00:01.000Z"),
      abandonedIterations: 0,
    });
    expect(report.requests).toBe(2);
    expect(report.byEndpoint[0].requests).toBe(2);
    expect(report.byEndpoint[0].failures).toBe(1);
    expect(report.byEndpoint[0].errorRateBasisPoints).toBe(5_000);
  });
});
