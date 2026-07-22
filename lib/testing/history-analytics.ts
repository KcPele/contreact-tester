import type { ApiTestRun, TestCaseRunResult } from "./types";
import {
  ratioBasisPoints,
  roundedIntegerRatio,
  toNonNegativeSafeInteger,
} from "./analytics-numbers";
import { compareCodeUnits } from "./deterministic-order";

export type HistoryAggregationOptions = {
  windowSize?: number;
};

export type HistoryTrendPoint = {
  runId: string;
  startedAt: string;
  evaluatedCaseCount: number;
  passRateBasisPoints: number | null;
  failureRateBasisPoints: number | null;
  errorRateBasisPoints: number | null;
  p50DurationMs: number | null;
  p95DurationMs: number | null;
};

export type RunHistoryTrend = {
  schemaVersion: 1;
  runCount: number;
  evaluatedCaseCount: number;
  passRateBasisPoints: number | null;
  failureRateBasisPoints: number | null;
  errorRateBasisPoints: number | null;
  p50DurationMs: number | null;
  p95DurationMs: number | null;
  points: HistoryTrendPoint[];
};

export type FlakyDetectionOptions = {
  minimumSamples?: number;
  windowSize?: number;
  minimumTransitions?: number;
  highConfidenceSamples?: number;
};

export type FlakyTestAnalysis = {
  testCaseId: string;
  samples: number;
  passes: number;
  failures: number;
  transitions: number;
  flaky: boolean;
  confidence: "insufficient" | "low" | "medium" | "high";
  confidenceBasisPoints: number;
  reasons: string[];
};

function positiveInteger(value: number | undefined, fallback: number): number {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback;
}

function chronological(runs: readonly ApiTestRun[]): ApiTestRun[] {
  return [...runs].sort((left, right) => {
    const leftTime = Date.parse(left.startedAt);
    const rightTime = Date.parse(right.startedAt);
    const time =
      (Number.isFinite(leftTime) ? leftTime : 0) -
      (Number.isFinite(rightTime) ? rightTime : 0);
    return time === 0 ? compareCodeUnits(left.id, right.id) : time;
  });
}

function newestWindow(runs: readonly ApiTestRun[], size: number): ApiTestRun[] {
  return chronological(runs).slice(-size);
}

function rateBasisPoints(count: number, total: number): number | null {
  return total === 0 ? null : ratioBasisPoints(count, total);
}

function durationSamples(results: readonly TestCaseRunResult[]): number[] {
  return results
    .filter(({ status }) => status !== "skipped")
    .map(({ durationMs }) => toNonNegativeSafeInteger(durationMs))
    .filter((duration): duration is number => duration !== null)
    .sort((left, right) => left - right);
}

function nearestRank(samples: readonly number[], percentile: number): number | null {
  if (samples.length === 0) return null;
  return samples[Math.max(0, Math.ceil(percentile * samples.length) - 1)];
}

function aggregateResults(results: readonly TestCaseRunResult[]) {
  const evaluated = results.filter(({ status }) => status !== "skipped");
  const passed = evaluated.filter(({ status }) => status === "passed").length;
  const failed = evaluated.filter(({ status }) => status === "failed").length;
  const errors = evaluated.filter(({ status }) => status === "error").length;
  const durations = durationSamples(results);
  return {
    evaluatedCaseCount: evaluated.length,
    passRateBasisPoints: rateBasisPoints(passed, evaluated.length),
    failureRateBasisPoints: rateBasisPoints(failed, evaluated.length),
    errorRateBasisPoints: rateBasisPoints(errors, evaluated.length),
    p50DurationMs: nearestRank(durations, 0.5),
    p95DurationMs: nearestRank(durations, 0.95),
  };
}

export function aggregateRunHistory(
  runs: readonly ApiTestRun[],
  options: HistoryAggregationOptions = {}
): RunHistoryTrend {
  const selected = newestWindow(runs, positiveInteger(options.windowSize, runs.length || 1));
  const aggregate = aggregateResults(selected.flatMap(({ results }) => results));
  return {
    schemaVersion: 1,
    runCount: selected.length,
    ...aggregate,
    points: selected.map((run) => ({
      runId: run.id,
      startedAt: run.startedAt,
      ...aggregateResults(run.results),
    })),
  };
}

function transitionCount(statuses: readonly ("passed" | "failed")[]): number {
  return statuses.slice(1).reduce(
    (count, status, index) => count + (status === statuses[index] ? 0 : 1),
    0
  );
}

export function detectFlakyTests(
  runs: readonly ApiTestRun[],
  options: FlakyDetectionOptions = {}
): FlakyTestAnalysis[] {
  const minimumSamples = positiveInteger(options.minimumSamples, 5);
  const windowSize = positiveInteger(options.windowSize, 20);
  const minimumTransitions = positiveInteger(options.minimumTransitions, 2);
  const highConfidenceSamples = positiveInteger(
    options.highConfidenceSamples,
    minimumSamples * 2
  );
  const observations = new Map<string, ("passed" | "failed")[]>();
  for (const run of chronological(runs)) {
    for (const result of run.results) {
      if (!observations.has(result.testCaseId)) {
        observations.set(result.testCaseId, []);
      }
      if (result.status !== "passed" && result.status !== "failed") continue;
      const values = observations.get(result.testCaseId) ?? [];
      values.push(result.status);
      observations.set(result.testCaseId, values.slice(-windowSize));
    }
  }

  return [...observations.entries()]
    .sort(([left], [right]) => compareCodeUnits(left, right))
    .map(([testCaseId, statuses]) => {
      const samples = statuses.length;
      const passes = statuses.filter((status) => status === "passed").length;
      const failures = samples - passes;
      const transitions = transitionCount(statuses);
      const enoughSamples = samples >= minimumSamples;
      const flaky =
        enoughSamples && passes > 0 && failures > 0 && transitions >= minimumTransitions;
      const transitionRate =
        samples < 2 ? 0 : (ratioBasisPoints(transitions, samples - 1) ?? 0);
      const balance =
        samples === 0
          ? 0
          : (ratioBasisPoints(Math.min(passes, failures) * 2, samples) ?? 0);
      const confidenceBasisPoints =
        roundedIntegerRatio(transitionRate * balance, 10_000) ?? 0;
      const reasons: string[] = [];
      if (!enoughSamples) {
        reasons.push(
          `Only ${samples} of ${minimumSamples} required pass/fail observations are available.`
        );
      } else if (passes === 0) {
        reasons.push("No passing observations in the selected window.");
      } else if (failures === 0) {
        reasons.push("No failing observations in the selected window.");
      } else if (transitions < minimumTransitions) {
        reasons.push(
          `Observed ${transitions} of ${minimumTransitions} required pass/fail transitions.`
        );
      } else {
        reasons.push(
          `Observed ${transitions} pass/fail transitions across ${samples} samples.`
        );
      }
      const confidence: FlakyTestAnalysis["confidence"] = !enoughSamples
        ? "insufficient"
        : !flaky
          ? "low"
          : samples >= highConfidenceSamples && confidenceBasisPoints >= 5_000
            ? "high"
            : confidenceBasisPoints >= 2_500
              ? "medium"
              : "low";
      return {
        testCaseId,
        samples,
        passes,
        failures,
        transitions,
        flaky,
        confidence,
        confidenceBasisPoints,
        reasons,
      };
    });
}
