import { BASIS_POINTS_SCALE, ratioBasisPoints } from "./analytics-numbers";
import { compareCodeUnits } from "./deterministic-order";
import type { ApiTestRun, TestCaseRunResult } from "./types";

/**
 * Assertions over a whole run rather than a single response.
 *
 * A per-case latency assertion answers "was this request fast", which one slow
 * outlier fails and one fast outlier hides. A gate wants the run-level answer:
 * p95 under budget, error rate under a ceiling, nothing undocumented. These are
 * the criteria a pipeline actually blocks on, so they are authored once per
 * backend and evaluated after the run rather than attached to a case.
 *
 * Every threshold reports **not-applicable** when the run carries no sample to
 * measure. A gate that passes because nothing was measured is worse than one
 * that says it could not measure — "no data" and "zero" mean opposite things.
 */

export const AGGREGATE_ASSERTION_KINDS = [
  "pass-rate-at-least",
  "failure-count-at-most",
  "error-rate-below",
  "latency-percentile-under",
  "latency-max-under",
  "latency-mean-under",
  "throughput-at-least",
  "run-duration-under",
  "undocumented-findings-at-most",
] as const;

export type AggregateAssertionKind = (typeof AGGREGATE_ASSERTION_KINDS)[number];

/** Nearest-rank percentiles only, so every reported value is a real sample. */
export const SUPPORTED_PERCENTILES = [50, 75, 90, 95, 99] as const;
export type SupportedPercentile = (typeof SUPPORTED_PERCENTILES)[number];

export type AggregateAssertionConfigMap = {
  "pass-rate-at-least": { basisPoints: number };
  "failure-count-at-most": { count: number };
  "error-rate-below": { basisPoints: number };
  "latency-percentile-under": { percentile: SupportedPercentile; maxMs: number };
  "latency-max-under": { maxMs: number };
  "latency-mean-under": { maxMs: number };
  "throughput-at-least": { requestsPerMinute: number };
  "run-duration-under": { maxMs: number };
  "undocumented-findings-at-most": { count: number };
};

/**
 * Optional narrowing. A latency budget that is realistic for a search endpoint
 * is not realistic for a report export, so a threshold can be scoped to the
 * endpoints it was written for instead of being weakened for everything.
 */
export type AggregateAssertionScope = {
  endpointIds?: readonly string[];
};

export type AggregateAssertion = {
  [Kind in AggregateAssertionKind]: {
    id: string;
    kind: Kind;
    label: string;
    enabled: boolean;
    scope?: AggregateAssertionScope;
    config: AggregateAssertionConfigMap[Kind];
  };
}[AggregateAssertionKind];

export type AggregateAssertionStatus = "passed" | "failed" | "not-applicable";

export type AggregateAssertionResult = {
  assertionId: string;
  kind: AggregateAssertionKind;
  label: string;
  status: AggregateAssertionStatus;
  /** Measured value in the assertion's own unit, absent when unmeasurable. */
  actual?: number;
  expected: number;
  /** Number of results the measurement was taken from. */
  sampleSize: number;
  message: string;
};

export type AggregateEvaluationInput = {
  run: ApiTestRun;
  /** Cases excluded from the gate, so rates match what the gate counts. */
  excludedCaseIds?: readonly string[];
  /** Count from `lib/testing/undocumented-behaviour`, when it was computed. */
  undocumentedFindingCount?: number;
};

export type AggregateEvaluationReport = {
  schemaVersion: 1;
  results: AggregateAssertionResult[];
  passed: number;
  failed: number;
  notApplicable: number;
};

export const AGGREGATE_ASSERTION_LABELS: Record<AggregateAssertionKind, string> = {
  "pass-rate-at-least": "Pass rate",
  "failure-count-at-most": "Failure count",
  "error-rate-below": "Error rate",
  "latency-percentile-under": "Latency percentile",
  "latency-max-under": "Slowest response",
  "latency-mean-under": "Mean response time",
  "throughput-at-least": "Throughput",
  "run-duration-under": "Run duration",
  "undocumented-findings-at-most": "Undocumented behaviour",
};

function formatBasisPoints(value: number): string {
  const percent = value / (BASIS_POINTS_SCALE / 100);
  return `${Number(percent.toFixed(2))}%`;
}

function inScope(result: TestCaseRunResult, scope?: AggregateAssertionScope): boolean {
  if (!scope?.endpointIds || scope.endpointIds.length === 0) return true;
  return scope.endpointIds.includes(result.endpointId);
}

/**
 * Nearest-rank: the smallest observed value at or above the requested rank.
 * Interpolating would report a duration no request actually took, which is
 * indefensible in a failure message that names a budget.
 */
export function nearestRankPercentile(
  samples: readonly number[],
  percentile: number
): number | undefined {
  if (samples.length === 0) return undefined;
  const sorted = [...samples].sort((left, right) => left - right);
  const rank = Math.ceil((percentile / 100) * sorted.length);
  return sorted[Math.min(Math.max(rank, 1), sorted.length) - 1];
}

type Sample = {
  /** Results that count toward pass/fail rates. */
  counted: TestCaseRunResult[];
  /** Durations of results that produced a response. */
  latencies: number[];
};

function collect(
  input: AggregateEvaluationInput,
  scope?: AggregateAssertionScope
): Sample {
  const excluded = new Set(input.excludedCaseIds ?? []);
  const counted: TestCaseRunResult[] = [];
  const latencies: number[] = [];
  for (const result of input.run.results) {
    if (!inScope(result, scope)) continue;
    if (excluded.has(result.testCaseId)) continue;
    if (result.status === "skipped") continue;
    counted.push(result);
    if (result.response) latencies.push(result.response.durationMs);
  }
  return { counted, latencies };
}

function notApplicable(
  assertion: AggregateAssertion,
  expected: number,
  reason: string
): AggregateAssertionResult {
  return {
    assertionId: assertion.id,
    kind: assertion.kind,
    label: assertion.label,
    status: "not-applicable",
    expected,
    sampleSize: 0,
    message: reason,
  };
}

function verdict(
  assertion: AggregateAssertion,
  input: {
    passed: boolean;
    actual: number;
    expected: number;
    sampleSize: number;
    message: string;
  }
): AggregateAssertionResult {
  return {
    assertionId: assertion.id,
    kind: assertion.kind,
    label: assertion.label,
    status: input.passed ? "passed" : "failed",
    actual: input.actual,
    expected: input.expected,
    sampleSize: input.sampleSize,
    message: input.message,
  };
}

function evaluateRate(
  assertion: Extract<AggregateAssertion, { kind: "pass-rate-at-least" | "error-rate-below" }>,
  sample: Sample
): AggregateAssertionResult {
  const { basisPoints: expected } = assertion.config;
  if (sample.counted.length === 0) {
    return notApplicable(assertion, expected, "No case in scope ran, so no rate was measured.");
  }
  const matching = sample.counted.filter((result) =>
    assertion.kind === "pass-rate-at-least"
      ? result.status === "passed"
      : result.status === "failed" || result.status === "error"
  ).length;
  const actual = ratioBasisPoints(matching, sample.counted.length) ?? 0;
  const passed = assertion.kind === "pass-rate-at-least" ? actual >= expected : actual < expected;
  const comparison = assertion.kind === "pass-rate-at-least" ? "at least" : "below";
  return verdict(assertion, {
    passed,
    actual,
    expected,
    sampleSize: sample.counted.length,
    message: `${formatBasisPoints(actual)} across ${sample.counted.length} case(s); required ${comparison} ${formatBasisPoints(expected)}.`,
  });
}

function evaluateLatency(
  assertion: Extract<
    AggregateAssertion,
    { kind: "latency-percentile-under" | "latency-max-under" | "latency-mean-under" }
  >,
  sample: Sample
): AggregateAssertionResult {
  const expected = assertion.config.maxMs;
  if (sample.latencies.length === 0) {
    return notApplicable(
      assertion,
      expected,
      "No case in scope produced a response, so latency was not measured."
    );
  }
  let actual: number;
  let described: string;
  if (assertion.kind === "latency-percentile-under") {
    actual = nearestRankPercentile(sample.latencies, assertion.config.percentile) ?? 0;
    described = `p${assertion.config.percentile}`;
  } else if (assertion.kind === "latency-max-under") {
    actual = Math.max(...sample.latencies);
    described = "slowest response";
  } else {
    const total = sample.latencies.reduce((sum, value) => sum + value, 0);
    actual = Math.round(total / sample.latencies.length);
    described = "mean response time";
  }
  return verdict(assertion, {
    passed: actual < expected,
    actual,
    expected,
    sampleSize: sample.latencies.length,
    message: `${described} ${actual}ms over ${sample.latencies.length} response(s); budget ${expected}ms.`,
  });
}

function evaluateThroughput(
  assertion: Extract<AggregateAssertion, { kind: "throughput-at-least" }>,
  run: ApiTestRun,
  sample: Sample
): AggregateAssertionResult {
  const expected = assertion.config.requestsPerMinute;
  const elapsed = run.durationMs ?? 0;
  if (sample.counted.length === 0 || elapsed <= 0) {
    return notApplicable(
      assertion,
      expected,
      "Throughput needs both a completed run duration and at least one case."
    );
  }
  const actual = Math.round((sample.counted.length * 60_000) / elapsed);
  return verdict(assertion, {
    passed: actual >= expected,
    actual,
    expected,
    sampleSize: sample.counted.length,
    message: `${actual} request(s)/minute over ${elapsed}ms; floor ${expected}.`,
  });
}

function evaluateCount(
  assertion: Extract<
    AggregateAssertion,
    { kind: "failure-count-at-most" | "undocumented-findings-at-most" }
  >,
  input: AggregateEvaluationInput,
  sample: Sample
): AggregateAssertionResult {
  const expected = assertion.config.count;
  if (assertion.kind === "undocumented-findings-at-most") {
    if (input.undocumentedFindingCount === undefined) {
      return notApplicable(
        assertion,
        expected,
        "Undocumented-behaviour analysis did not run for this run."
      );
    }
    const actual = input.undocumentedFindingCount;
    return verdict(assertion, {
      passed: actual <= expected,
      actual,
      expected,
      sampleSize: sample.counted.length,
      message: `${actual} undocumented finding(s); ceiling ${expected}.`,
    });
  }
  const actual = sample.counted.filter(
    (result) => result.status === "failed" || result.status === "error"
  ).length;
  return verdict(assertion, {
    passed: actual <= expected,
    actual,
    expected,
    sampleSize: sample.counted.length,
    message: `${actual} failing case(s); ceiling ${expected}.`,
  });
}

function evaluateRunDuration(
  assertion: Extract<AggregateAssertion, { kind: "run-duration-under" }>,
  run: ApiTestRun
): AggregateAssertionResult {
  const expected = assertion.config.maxMs;
  if (run.durationMs === undefined) {
    return notApplicable(assertion, expected, "The run has no recorded duration.");
  }
  return verdict(assertion, {
    passed: run.durationMs < expected,
    actual: run.durationMs,
    expected,
    sampleSize: run.results.length,
    message: `Run took ${run.durationMs}ms; budget ${expected}ms.`,
  });
}

export function evaluateAggregateAssertion(
  assertion: AggregateAssertion,
  input: AggregateEvaluationInput
): AggregateAssertionResult {
  const sample = collect(input, assertion.scope);
  switch (assertion.kind) {
    case "pass-rate-at-least":
    case "error-rate-below":
      return evaluateRate(assertion, sample);
    case "latency-percentile-under":
    case "latency-max-under":
    case "latency-mean-under":
      return evaluateLatency(assertion, sample);
    case "throughput-at-least":
      return evaluateThroughput(assertion, input.run, sample);
    case "run-duration-under":
      return evaluateRunDuration(assertion, input.run);
    case "failure-count-at-most":
    case "undocumented-findings-at-most":
      return evaluateCount(assertion, input, sample);
  }
}

export function evaluateAggregateAssertions(
  assertions: readonly AggregateAssertion[],
  input: AggregateEvaluationInput
): AggregateEvaluationReport {
  const results = assertions
    .filter((assertion) => assertion.enabled)
    .slice()
    .sort((left, right) => compareCodeUnits(left.id, right.id))
    .map((assertion) => evaluateAggregateAssertion(assertion, input));
  return {
    schemaVersion: 1,
    results,
    passed: results.filter((result) => result.status === "passed").length,
    failed: results.filter((result) => result.status === "failed").length,
    notApplicable: results.filter((result) => result.status === "not-applicable").length,
  };
}

/** A failed threshold fails the build; an unmeasurable one never does. */
export function aggregateGateFailed(report: AggregateEvaluationReport): boolean {
  return report.failed > 0;
}

export function formatAggregateReport(report: AggregateEvaluationReport): string[] {
  if (report.results.length === 0) return [];
  const lines = ["", "  Run thresholds"];
  for (const result of report.results) {
    const mark =
      result.status === "passed" ? "PASS" : result.status === "failed" ? "FAIL" : "N/A ";
    lines.push(`    ${mark}  ${result.label}`);
    lines.push(`          ${result.message}`);
  }
  return lines;
}
