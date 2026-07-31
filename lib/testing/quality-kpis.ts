import { ratioBasisPoints } from "./analytics-numbers";
import type { CoverageTaxonomyReport } from "./coverage-taxonomy";
import type { RunHistoryTrend } from "./history-analytics";
import type { ApiTestRunComparison } from "./run-comparison";
import type { QuarantineView } from "./quarantine";
import type { ApiTestRun } from "./types";

/**
 * The five questions a lead opens the report to answer:
 * is the API healthy, what regressed, what is flaky, what is untested, and
 * what did it cost.
 *
 * Each KPI carries its own `available` flag rather than defaulting to zero.
 * A missing measurement and a measured zero mean opposite things, and
 * collapsing them is how a dashboard starts lying.
 */

export type Kpi = {
  id: string;
  label: string;
  /** Formatted for display; absent when the measurement does not exist yet. */
  value: string;
  detail: string;
  tone: "neutral" | "good" | "warn" | "bad";
  available: boolean;
};

function percent(basisPoints: number | null): string {
  return basisPoints === null ? "—" : `${(basisPoints / 100).toFixed(1)}%`;
}

function toneForRate(basisPoints: number | null): Kpi["tone"] {
  if (basisPoints === null) return "neutral";
  if (basisPoints >= 9_500) return "good";
  if (basisPoints >= 8_000) return "warn";
  return "bad";
}

export type QualityKpiInput = {
  trend: RunHistoryTrend;
  coverage: CoverageTaxonomyReport;
  comparison?: ApiTestRunComparison;
  quarantine: readonly QuarantineView[];
  latestRun?: ApiTestRun;
  /** AI drafts approved and generated, when the workspace uses AI. */
  aiDrafts?: { approved: number; generated: number };
};

export function buildQualityKpis(input: QualityKpiInput): Kpi[] {
  const regressions = input.comparison?.cases.filter(
    (entry) => entry.classification === "new-regression"
  ).length;
  const fixes = input.comparison?.cases.filter(
    (entry) => entry.classification === "fix"
  ).length;

  const staleQuarantine = input.quarantine.filter((view) => view.stale).length;
  const releasable = input.quarantine.filter((view) => view.readyToRelease).length;

  const kpis: Kpi[] = [
    {
      id: "health",
      label: "Pass rate",
      value: percent(input.trend.passRateBasisPoints),
      detail: `${input.trend.runCount} runs · ${input.trend.evaluatedCaseCount} cases`,
      tone: toneForRate(input.trend.passRateBasisPoints),
      available: input.trend.passRateBasisPoints !== null,
    },
    {
      id: "regressions",
      label: "New regressions",
      value: regressions === undefined ? "—" : String(regressions),
      detail: input.comparison
        ? `${fixes ?? 0} fixed since the previous run`
        : "Needs two runs to compare",
      tone: regressions === undefined ? "neutral" : regressions > 0 ? "bad" : "good",
      available: regressions !== undefined,
    },
    {
      id: "quarantine",
      label: "Quarantined",
      value: String(input.quarantine.length),
      detail: input.quarantine.length === 0
        ? "Nothing quarantined"
        : `${staleQuarantine} stale · ${releasable} ready to release`,
      tone: staleQuarantine > 0 ? "warn" : "neutral",
      available: true,
    },
    {
      id: "functional-coverage",
      label: "Functional coverage",
      value: percent(input.coverage.functional.basisPoints),
      detail: `${input.coverage.functional.covered}/${input.coverage.functional.total} endpoints exercised`,
      tone: toneForRate(input.coverage.functional.basisPoints),
      available: input.coverage.functional.basisPoints !== null,
    },
    {
      id: "production-coverage",
      label: "Production-grade coverage",
      value: percent(input.coverage.productionGrade.basisPoints),
      detail: "Mean of the seven dimensions",
      tone: toneForRate(input.coverage.productionGrade.basisPoints),
      available: input.coverage.productionGrade.basisPoints !== null,
    },
    {
      id: "duration",
      label: "Latest run time",
      value: input.latestRun?.durationMs === undefined
        ? "—"
        : `${(input.latestRun.durationMs / 1_000).toFixed(1)}s`,
      detail: input.latestRun
        ? `${input.latestRun.total} cases · p95 ${
            input.trend.p95DurationMs === null ? "—" : `${input.trend.p95DurationMs}ms`
          }`
        : "No runs yet",
      tone: "neutral",
      available: input.latestRun?.durationMs !== undefined,
    },
  ];

  if (input.aiDrafts && input.aiDrafts.generated > 0) {
    const acceptance = ratioBasisPoints(input.aiDrafts.approved, input.aiDrafts.generated);
    kpis.push({
      id: "ai-acceptance",
      label: "AI draft acceptance",
      value: percent(acceptance),
      detail: `${input.aiDrafts.approved} of ${input.aiDrafts.generated} drafts kept`,
      // Volume is not the goal; acceptance is the measure worth tracking.
      tone: "neutral",
      available: acceptance !== null,
    });
  }

  return kpis;
}
