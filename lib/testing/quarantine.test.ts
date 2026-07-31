import { describe, expect, it } from "vitest";
import type { FlakyTestAnalysis } from "./history-analytics";
import {
  buildQuarantineViews,
  gateExcludes,
  quarantineAgeDays,
  summarizeGate,
  type QuarantineEntry,
} from "./quarantine";

const NOW = new Date("2026-07-30T00:00:00.000Z");

function entry(testCaseId: string, daysAgo: number): QuarantineEntry {
  return {
    testCaseId,
    reason: "intermittent timeout",
    quarantinedAt: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(),
  };
}

function analysis(
  testCaseId: string,
  overrides: Partial<FlakyTestAnalysis> = {}
): FlakyTestAnalysis {
  return {
    testCaseId,
    samples: 10,
    passes: 5,
    failures: 5,
    transitions: 4,
    flaky: true,
    confidence: "high",
    confidenceBasisPoints: 8_000,
    reasons: [],
    ...overrides,
  };
}

describe("quarantineAgeDays", () => {
  it("measures whole days since quarantine", () => {
    expect(quarantineAgeDays(entry("t-1", 3), NOW)).toBe(3);
  });

  it("treats a future or malformed timestamp as zero rather than negative", () => {
    expect(quarantineAgeDays(entry("t-1", -5), NOW)).toBe(0);
    expect(quarantineAgeDays({ ...entry("t-1", 0), quarantinedAt: "nonsense" }, NOW)).toBe(0);
  });
});

describe("gateExcludes", () => {
  it("excludes only the quarantined case", () => {
    const quarantined = [entry("t-1", 1)];

    expect(gateExcludes(quarantined, "t-1")).toBe(true);
    expect(gateExcludes(quarantined, "t-2")).toBe(false);
  });
});

describe("summarizeGate", () => {
  it("passes when the only failures are quarantined, but still counts them", () => {
    const summary = summarizeGate(
      [
        { testCaseId: "t-1", status: "failed" },
        { testCaseId: "t-2", status: "passed" },
      ],
      [entry("t-1", 1)]
    );

    expect(summary).toEqual({
      total: 2,
      failing: 0,
      quarantinedFailures: 1,
      passed: true,
    });
  });

  it("fails on any unquarantined failure", () => {
    const summary = summarizeGate(
      [
        { testCaseId: "t-1", status: "failed" },
        { testCaseId: "t-2", status: "error" },
      ],
      [entry("t-1", 1)]
    );

    expect(summary).toMatchObject({ failing: 1, quarantinedFailures: 1, passed: false });
  });

  it("treats an errored case as a failure, not a pass", () => {
    const summary = summarizeGate([{ testCaseId: "t-1", status: "error" }], []);

    expect(summary.passed).toBe(false);
  });

  it("passes a run with no failures at all", () => {
    expect(summarizeGate([{ testCaseId: "t-1", status: "passed" }], []).passed).toBe(true);
  });
});

describe("buildQuarantineViews", () => {
  const names = new Map([["t-1", "checkout returns 201"]]);

  it("resolves a name, falling back to the id", () => {
    const [named, unnamed] = buildQuarantineViews({
      entries: [entry("t-1", 1), entry("t-2", 1)],
      analyses: [],
      names,
      now: NOW,
    });

    expect(named.name).toBe("checkout returns 201");
    expect(unnamed.name).toBe("t-2");
  });

  it("marks an entry stale once it passes the threshold", () => {
    const [fresh, stale] = buildQuarantineViews({
      entries: [entry("t-1", 13), entry("t-2", 14)],
      analyses: [],
      names,
      now: NOW,
    });

    expect(fresh.stale).toBe(false);
    expect(stale.stale).toBe(true);
  });

  it("suggests release only on confident evidence of stability", () => {
    const [steady, stillFlaky, unknown] = buildQuarantineViews({
      entries: [entry("t-1", 1), entry("t-2", 1), entry("t-3", 1)],
      analyses: [
        analysis("t-1", { flaky: false, confidence: "high" }),
        analysis("t-2", { flaky: true }),
        analysis("t-3", { flaky: false, confidence: "insufficient" }),
      ],
      names,
      now: NOW,
    });

    expect(steady.readyToRelease).toBe(true);
    expect(stillFlaky.readyToRelease).toBe(false);
    // Absent evidence is not evidence of stability.
    expect(unknown.readyToRelease).toBe(false);
  });

  it("does not suggest release when there is no analysis at all", () => {
    const [view] = buildQuarantineViews({
      entries: [entry("t-1", 1)],
      analyses: [],
      names,
      now: NOW,
    });

    expect(view.readyToRelease).toBe(false);
    expect(view.analysis).toBeUndefined();
  });

  it("orders deterministically", () => {
    const views = buildQuarantineViews({
      entries: [entry("t-2", 1), entry("t-1", 1)],
      analyses: [],
      names,
      now: NOW,
    });

    expect(views.map((view) => view.entry.testCaseId)).toEqual(["t-1", "t-2"]);
  });
});
