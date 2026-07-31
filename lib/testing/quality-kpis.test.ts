import { describe, expect, it } from "vitest";
import type { CoverageTaxonomyReport } from "./coverage-taxonomy";
import type { RunHistoryTrend } from "./history-analytics";
import { buildQualityKpis, type QualityKpiInput } from "./quality-kpis";
import type { ApiTestRunComparison } from "./run-comparison";
import type { QuarantineView } from "./quarantine";

function trend(overrides: Partial<RunHistoryTrend> = {}): RunHistoryTrend {
  return {
    runCount: 5,
    evaluatedCaseCount: 40,
    passRateBasisPoints: 9_800,
    failureRateBasisPoints: 200,
    p50DurationMs: 100,
    p95DurationMs: 250,
    points: [],
    ...overrides,
  } as RunHistoryTrend;
}

function coverage(overrides: Partial<CoverageTaxonomyReport> = {}): CoverageTaxonomyReport {
  return {
    schemaVersion: 1,
    endpointCount: 4,
    functional: { covered: 3, total: 4, basisPoints: 7_500 },
    productionGrade: { basisPoints: 4_000 },
    dimensions: [],
    endpoints: [],
    ...overrides,
  };
}

function input(overrides: Partial<QualityKpiInput> = {}): QualityKpiInput {
  return { trend: trend(), coverage: coverage(), quarantine: [], ...overrides };
}

const byId = (kpis: ReturnType<typeof buildQualityKpis>, id: string) =>
  kpis.find((kpi) => kpi.id === id)!;

describe("buildQualityKpis", () => {
  it("answers the five report questions", () => {
    const kpis = buildQualityKpis(input());

    expect(kpis.map((kpi) => kpi.id)).toEqual([
      "health",
      "regressions",
      "quarantine",
      "functional-coverage",
      "production-coverage",
      "duration",
    ]);
  });

  it("distinguishes an absent measurement from a measured zero", () => {
    const absent = buildQualityKpis(input({
      trend: trend({ passRateBasisPoints: null }),
    }));
    expect(byId(absent, "health")).toMatchObject({ value: "—", available: false });

    const zero = buildQualityKpis(input({
      trend: trend({ passRateBasisPoints: 0 }),
    }));
    expect(byId(zero, "health")).toMatchObject({ value: "0.0%", available: true });
  });

  it("says why a comparison is missing rather than reporting zero regressions", () => {
    const kpi = byId(buildQualityKpis(input()), "regressions");

    expect(kpi.value).toBe("—");
    expect(kpi.detail).toContain("two runs");
    expect(kpi.available).toBe(false);
  });

  it("counts regressions and fixes from a comparison", () => {
    const comparison = {
      cases: [
        { classification: "new-regression" },
        { classification: "new-regression" },
        { classification: "fix" },
        { classification: "stable-pass" },
      ],
    } as unknown as ApiTestRunComparison;

    const kpi = byId(buildQualityKpis(input({ comparison })), "regressions");

    expect(kpi).toMatchObject({ value: "2", tone: "bad", available: true });
    expect(kpi.detail).toContain("1 fixed");
  });

  it("reads clean when a comparison shows no regressions", () => {
    const comparison = { cases: [{ classification: "stable-pass" }] } as unknown as ApiTestRunComparison;

    expect(byId(buildQualityKpis(input({ comparison })), "regressions").tone).toBe("good");
  });

  it("warns when quarantine has gone stale", () => {
    const quarantine = [
      { stale: true, readyToRelease: false },
      { stale: false, readyToRelease: true },
    ] as unknown as QuarantineView[];

    const kpi = byId(buildQualityKpis(input({ quarantine })), "quarantine");

    expect(kpi).toMatchObject({ value: "2", tone: "warn" });
    expect(kpi.detail).toContain("1 stale");
    expect(kpi.detail).toContain("1 ready");
  });

  it("grades pass rate by band", () => {
    const good = buildQualityKpis(input({ trend: trend({ passRateBasisPoints: 9_600 }) }));
    const warn = buildQualityKpis(input({ trend: trend({ passRateBasisPoints: 8_500 }) }));
    const bad = buildQualityKpis(input({ trend: trend({ passRateBasisPoints: 5_000 }) }));

    expect(byId(good, "health").tone).toBe("good");
    expect(byId(warn, "health").tone).toBe("warn");
    expect(byId(bad, "health").tone).toBe("bad");
  });

  it("adds AI acceptance only when drafts were generated", () => {
    const without = buildQualityKpis(input({ aiDrafts: { approved: 0, generated: 0 } }));
    expect(without.some((kpi) => kpi.id === "ai-acceptance")).toBe(false);

    const with_ = buildQualityKpis(input({ aiDrafts: { approved: 3, generated: 12 } }));
    expect(byId(with_, "ai-acceptance")).toMatchObject({ value: "25.0%" });
  });

  it("reports the latest run duration, or says there is none", () => {
    const none = byId(buildQualityKpis(input()), "duration");
    expect(none).toMatchObject({ value: "—", available: false });

    const latest = byId(
      buildQualityKpis(input({ latestRun: { durationMs: 2_500, total: 8 } as never })),
      "duration"
    );
    expect(latest.value).toBe("2.5s");
  });
});
