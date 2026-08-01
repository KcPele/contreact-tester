import { nearestRankPercentile } from "../aggregate-assertions";
import { ratioBasisPoints } from "../analytics-numbers";
import { compareCodeUnits } from "../deterministic-order";
import type { TestCaseRunResult } from "../types";

/**
 * What a performance run actually measured.
 *
 * Every figure is reported with the sample count it came from. A p99 taken from
 * eleven requests is arithmetic, not evidence, and presenting it beside a p99
 * from ten thousand without saying so is how a number nobody should trust ends
 * up in a decision.
 */

export type LatencyDistribution = {
  samples: number;
  min: number;
  p50: number;
  p75: number;
  p90: number;
  p95: number;
  p99: number;
  max: number;
  mean: number;
  /**
   * False when there are too few samples for the tail percentiles to mean
   * anything. p99 needs 100 samples before it describes the 99th percentile
   * rather than simply the maximum.
   */
  tailIsMeaningful: boolean;
};

export type EndpointPerformance = {
  endpointId: string;
  testCaseName: string;
  distribution: LatencyDistribution;
  errorRateBasisPoints: number;
  requests: number;
  failures: number;
};

export type PerformanceReport = {
  schemaVersion: 1;
  profileName: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  requests: number;
  failures: number;
  errorRateBasisPoints: number;
  /** Completed requests per second over the wall-clock window. */
  throughputPerSecond: number;
  overall: LatencyDistribution;
  byEndpoint: EndpointPerformance[];
  /** Iterations abandoned because the profile hit its time limit. */
  abandonedIterations: number;
};

/** Below this, the tail percentiles are the largest samples wearing a label. */
export const MEANINGFUL_TAIL_SAMPLES = 100;

export function summarizeLatency(durations: readonly number[]): LatencyDistribution {
  if (durations.length === 0) {
    return {
      samples: 0,
      min: 0,
      p50: 0,
      p75: 0,
      p90: 0,
      p95: 0,
      p99: 0,
      max: 0,
      mean: 0,
      tailIsMeaningful: false,
    };
  }
  const sorted = [...durations].sort((left, right) => left - right);
  const total = sorted.reduce((sum, value) => sum + value, 0);
  return {
    samples: sorted.length,
    min: sorted[0],
    p50: nearestRankPercentile(sorted, 50) ?? 0,
    p75: nearestRankPercentile(sorted, 75) ?? 0,
    p90: nearestRankPercentile(sorted, 90) ?? 0,
    p95: nearestRankPercentile(sorted, 95) ?? 0,
    p99: nearestRankPercentile(sorted, 99) ?? 0,
    max: sorted[sorted.length - 1],
    mean: Math.round(total / sorted.length),
    tailIsMeaningful: sorted.length >= MEANINGFUL_TAIL_SAMPLES,
  };
}

export function buildPerformanceReport(input: {
  profileName: string;
  results: readonly TestCaseRunResult[];
  startedAt: Date;
  completedAt: Date;
  abandonedIterations: number;
}): PerformanceReport {
  const durationMs = Math.max(input.completedAt.getTime() - input.startedAt.getTime(), 0);
  const measured = input.results.filter((result) => result.response);
  const durations = measured.map((result) => result.response!.durationMs);
  const failures = input.results.filter(
    (result) => result.status === "failed" || result.status === "error"
  ).length;

  const byEndpoint = new Map<
    string,
    { name: string; durations: number[]; failures: number; requests: number }
  >();
  for (const result of input.results) {
    const bucket = byEndpoint.get(result.endpointId) ?? {
      name: result.testCaseName,
      durations: [],
      failures: 0,
      requests: 0,
    };
    // Requests are counted once. A failing case still produces a response, so
    // adding latency samples to the failure count double-counted every one.
    bucket.requests += 1;
    if (result.response) bucket.durations.push(result.response.durationMs);
    if (result.status === "failed" || result.status === "error") bucket.failures += 1;
    byEndpoint.set(result.endpointId, bucket);
  }

  return {
    schemaVersion: 1,
    profileName: input.profileName,
    startedAt: input.startedAt.toISOString(),
    completedAt: input.completedAt.toISOString(),
    durationMs,
    requests: input.results.length,
    failures,
    errorRateBasisPoints:
      input.results.length === 0 ? 0 : (ratioBasisPoints(failures, input.results.length) ?? 0),
    // Wall clock, not the sum of request times: concurrency is the whole point,
    // and dividing by summed latency would report a rate nobody achieved.
    throughputPerSecond:
      durationMs === 0
        ? 0
        : Math.round((input.results.length / durationMs) * 1_000 * 100) / 100,
    overall: summarizeLatency(durations),
    byEndpoint: [...byEndpoint.entries()]
      .map(([endpointId, bucket]) => ({
        endpointId,
        testCaseName: bucket.name,
        distribution: summarizeLatency(bucket.durations),
        requests: bucket.requests,
        failures: bucket.failures,
        errorRateBasisPoints:
          bucket.requests === 0
            ? 0
            : (ratioBasisPoints(bucket.failures, bucket.requests) ?? 0),
      }))
      .sort((left, right) => right.distribution.p95 - left.distribution.p95 ||
        compareCodeUnits(left.endpointId, right.endpointId)),
    abandonedIterations: input.abandonedIterations,
  };
}

export function formatPerformanceReport(report: PerformanceReport): string {
  const lines = [
    `Performance · ${report.profileName}`,
    "",
    `  ${report.requests} request(s) in ${report.durationMs}ms · ${report.throughputPerSecond}/s`,
    `  ${report.failures} failed (${(report.errorRateBasisPoints / 100).toFixed(2)}%)`,
    `  p50 ${report.overall.p50}ms · p95 ${report.overall.p95}ms · p99 ${report.overall.p99}ms · max ${report.overall.max}ms`,
  ];
  if (!report.overall.tailIsMeaningful) {
    lines.push(
      `  Fewer than ${MEANINGFUL_TAIL_SAMPLES} samples — treat p95 and p99 as the slowest requests, not as percentiles.`
    );
  }
  if (report.abandonedIterations > 0) {
    lines.push(`  ${report.abandonedIterations} iteration(s) abandoned at the time limit.`);
  }
  lines.push("", "  Slowest endpoints");
  for (const entry of report.byEndpoint.slice(0, 10)) {
    lines.push(
      `    p95 ${String(entry.distribution.p95).padStart(6)}ms  ${entry.testCaseName} (${entry.requests} request(s))`
    );
  }
  return lines.join("\n");
}
