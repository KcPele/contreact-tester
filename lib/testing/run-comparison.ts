import type {
  ApiTestRun,
  AssertionResult,
  TestCaseRunResult,
} from "./types";

export type CaseComparisonClassification =
  | "new-regression"
  | "fix"
  | "unchanged-failure"
  | "unchanged-pass"
  | "status-change"
  | "added"
  | "removed";

export type AssertionComparisonClassification =
  | "new-regression"
  | "fix"
  | "unchanged-failure"
  | "unchanged-pass"
  | "added"
  | "removed";

export type ComparisonThreshold = {
  /** Whole units. All supplied thresholds must be met to classify a delta. */
  absolute?: number;
  /** Integer hundredths of one percent. */
  relativeBasisPoints?: number;
};

export type RunComparisonThresholds = {
  latency?: ComparisonThreshold;
  payloadBytes?: ComparisonThreshold;
};

export type MetricDelta = {
  before: number;
  after: number;
  delta: number;
  relativeBasisPoints: number | null;
  thresholdExceeded: boolean;
  classification: "regressed" | "improved" | "within-threshold";
};

export type AssertionComparison = {
  assertionId: string;
  classification: AssertionComparisonClassification;
  beforePassed?: boolean;
  afterPassed?: boolean;
  expectedChanged: boolean;
  actualChanged: boolean;
  messageChanged: boolean;
};

export type TestCaseComparison = {
  testCaseId: string;
  endpointId: string;
  testCaseName: string;
  classification: CaseComparisonClassification;
  beforeStatus?: TestCaseRunResult["status"];
  afterStatus?: TestCaseRunResult["status"];
  statusChanged: boolean;
  responseStatus: {
    before: number | null;
    after: number | null;
    changed: boolean;
  };
  latency: MetricDelta | null;
  payloadBytes: MetricDelta | null;
  assertions: AssertionComparison[];
};

export type ApiTestRunComparison = {
  schemaVersion: 1;
  baselineRunId: string;
  currentRunId: string;
  thresholds: RunComparisonThresholds;
  summary: {
    totalCompared: number;
    newRegressions: number;
    fixes: number;
    unchangedFailures: number;
    added: number;
    removed: number;
  };
  cases: TestCaseComparison[];
};

const encoder = new TextEncoder();

function isFailure(status: TestCaseRunResult["status"]): boolean {
  return status === "failed" || status === "error";
}

function classifyCase(
  before: TestCaseRunResult | undefined,
  after: TestCaseRunResult | undefined
): CaseComparisonClassification {
  if (!before) return "added";
  if (!after) return "removed";
  if (before.status === "passed" && isFailure(after.status)) return "new-regression";
  if (isFailure(before.status) && after.status === "passed") return "fix";
  if (isFailure(before.status) && isFailure(after.status)) return "unchanged-failure";
  if (before.status === "passed" && after.status === "passed") return "unchanged-pass";
  return "status-change";
}

function wholeMetric(value: number | undefined): number | null {
  return value === undefined || !Number.isFinite(value)
    ? null
    : Math.max(0, Math.round(value));
}

function normalizeThreshold(
  threshold: ComparisonThreshold | undefined
): ComparisonThreshold | undefined {
  if (!threshold) return undefined;
  const absolute = wholeMetric(threshold.absolute);
  const relative = wholeMetric(threshold.relativeBasisPoints);
  return {
    ...(absolute === null ? {} : { absolute }),
    ...(relative === null ? {} : { relativeBasisPoints: relative }),
  };
}

function normalizeThresholds(
  thresholds: RunComparisonThresholds
): RunComparisonThresholds {
  const latency = normalizeThreshold(thresholds.latency);
  const payloadBytes = normalizeThreshold(thresholds.payloadBytes);
  return {
    ...(latency ? { latency } : {}),
    ...(payloadBytes ? { payloadBytes } : {}),
  };
}

function relativeBasisPoints(before: number, delta: number): number | null {
  if (before === 0) return null;
  return Math.round((delta * 10_000) / before);
}

function metricDelta(
  before: number | null,
  after: number | null,
  threshold: ComparisonThreshold | undefined
): MetricDelta | null {
  if (before === null || after === null) return null;
  const delta = after - before;
  const relative = relativeBasisPoints(before, delta);
  const checks: boolean[] = [];
  if (threshold?.absolute !== undefined) {
    checks.push(Math.abs(delta) >= Math.max(0, threshold.absolute));
  }
  if (threshold?.relativeBasisPoints !== undefined && relative !== null) {
    checks.push(
      Math.abs(relative) >= Math.max(0, threshold.relativeBasisPoints)
    );
  }
  const thresholdExceeded =
    delta !== 0 && (checks.length === 0 || checks.every(Boolean));
  return {
    before,
    after,
    delta,
    relativeBasisPoints: relative,
    thresholdExceeded,
    classification: !thresholdExceeded
      ? "within-threshold"
      : delta > 0
        ? "regressed"
        : "improved",
  };
}

function payloadBytes(result: TestCaseRunResult | undefined): number | null {
  if (!result?.response) return null;
  const original = result.response.truncation?.body?.originalBytes;
  if (original !== undefined) return wholeMetric(original);
  if (result.response.body === undefined) return 0;
  try {
    const serialized = JSON.stringify(result.response.body);
    return serialized === undefined ? 0 : encoder.encode(serialized).byteLength;
  } catch {
    return null;
  }
}

function stableValue(
  value: unknown,
  ancestors = new WeakSet<object>()
): string {
  if (value === undefined) return "undefined";
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value !== "object") return `${typeof value}:${String(value)}`;
  if (ancestors.has(value)) return "[Circular]";
  ancestors.add(value);
  const serialized = Array.isArray(value)
    ? `[${value.map((child) => stableValue(child, ancestors)).join(",")}]`
    : `{${Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(
          ([key, child]) =>
            `${JSON.stringify(key)}:${stableValue(child, ancestors)}`
        )
        .join(",")}}`;
  ancestors.delete(value);
  return serialized;
}

function compareAssertions(
  before: readonly AssertionResult[],
  after: readonly AssertionResult[]
): AssertionComparison[] {
  const beforeById = new Map(before.map((assertion) => [assertion.assertionId, assertion]));
  const afterById = new Map(after.map((assertion) => [assertion.assertionId, assertion]));
  const ids = [...new Set([...beforeById.keys(), ...afterById.keys()])].sort();
  return ids.map((assertionId) => {
    const previous = beforeById.get(assertionId);
    const current = afterById.get(assertionId);
    const classification: AssertionComparisonClassification = !previous
      ? "added"
      : !current
        ? "removed"
        : previous.passed && !current.passed
          ? "new-regression"
          : !previous.passed && current.passed
            ? "fix"
            : previous.passed
              ? "unchanged-pass"
              : "unchanged-failure";
    return {
      assertionId,
      classification,
      ...(previous ? { beforePassed: previous.passed } : {}),
      ...(current ? { afterPassed: current.passed } : {}),
      expectedChanged: stableValue(previous?.expected) !== stableValue(current?.expected),
      actualChanged: stableValue(previous?.actual) !== stableValue(current?.actual),
      messageChanged: previous?.message !== current?.message,
    };
  });
}

export function compareApiTestRuns(
  baseline: ApiTestRun,
  current: ApiTestRun,
  thresholds: RunComparisonThresholds = {}
): ApiTestRunComparison {
  const resolvedThresholds = normalizeThresholds(thresholds);
  const beforeById = new Map(baseline.results.map((result) => [result.testCaseId, result]));
  const afterById = new Map(current.results.map((result) => [result.testCaseId, result]));
  const ids = [...new Set([...beforeById.keys(), ...afterById.keys()])].sort();
  const cases = ids.map((testCaseId): TestCaseComparison => {
    const before = beforeById.get(testCaseId);
    const after = afterById.get(testCaseId);
    return {
      testCaseId,
      endpointId: after?.endpointId ?? before?.endpointId ?? "",
      testCaseName: after?.testCaseName ?? before?.testCaseName ?? testCaseId,
      classification: classifyCase(before, after),
      ...(before ? { beforeStatus: before.status } : {}),
      ...(after ? { afterStatus: after.status } : {}),
      statusChanged: before?.status !== after?.status,
      responseStatus: {
        before: before?.response?.status ?? null,
        after: after?.response?.status ?? null,
        changed: before?.response?.status !== after?.response?.status,
      },
      latency: metricDelta(
        wholeMetric(before?.durationMs),
        wholeMetric(after?.durationMs),
        resolvedThresholds.latency
      ),
      payloadBytes: metricDelta(
        payloadBytes(before),
        payloadBytes(after),
        resolvedThresholds.payloadBytes
      ),
      assertions: compareAssertions(
        before?.assertionResults ?? [],
        after?.assertionResults ?? []
      ),
    };
  });
  return {
    schemaVersion: 1,
    baselineRunId: baseline.id,
    currentRunId: current.id,
    thresholds: resolvedThresholds,
    summary: {
      totalCompared: cases.length,
      newRegressions: cases.filter(({ classification }) => classification === "new-regression").length,
      fixes: cases.filter(({ classification }) => classification === "fix").length,
      unchangedFailures: cases.filter(({ classification }) => classification === "unchanged-failure").length,
      added: cases.filter(({ classification }) => classification === "added").length,
      removed: cases.filter(({ classification }) => classification === "removed").length,
    },
    cases,
  };
}
