import { compareCodeUnits } from "./deterministic-order";
import { quarantineAgeDays, type QuarantineEntry } from "./quarantine";
import type { ApiTestCase, ApiTestRun } from "./types";

/**
 * A periodic review of the suite itself.
 *
 * Test suites rot quietly. A case that has passed on every run for months may
 * be proving something valuable or may be asserting nothing; a case that has
 * not run at all is not coverage; a quarantine entry nobody revisits is a
 * failure that has been forgotten rather than fixed.
 *
 * This is the documented mitigation for AI-driven false confidence: generation
 * makes it cheap to add tests, and cheap-to-add tests accumulate. Nothing here
 * deletes anything — every finding is a prompt for a human decision.
 */

export const SUITE_AUDIT_FINDINGS = [
  "never-run",
  "never-failed",
  "stale",
  "no-assertions",
  "assertion-free-coverage",
  "long-quarantined",
  "disabled",
] as const;

export type SuiteAuditFindingKind = (typeof SUITE_AUDIT_FINDINGS)[number];

export type SuiteAuditFinding = {
  kind: SuiteAuditFindingKind;
  testCaseId: string;
  testCaseName: string;
  detail: string;
  /** The question to answer, not an instruction. */
  question: string;
};

export type SuiteAuditReport = {
  schemaVersion: 1;
  findings: SuiteAuditFinding[];
  reviewedCases: number;
  /** Runs the audit had to work from; few runs weaken every conclusion. */
  runsConsidered: number;
  /** True when there is enough history for the age-based findings to mean anything. */
  sufficientHistory: boolean;
};

export type SuiteAuditInput = {
  testCases: readonly ApiTestCase[];
  runs: readonly ApiTestRun[];
  quarantine?: readonly QuarantineEntry[];
  now?: Date;
  /** Runs a case must have appeared in before "never failed" means anything. */
  minimumRuns?: number;
  /** Days without an appearance before a case counts as stale. */
  staleAfterDays?: number;
  /** Days in quarantine before it counts as forgotten. */
  quarantineStaleDays?: number;
};

export const SUITE_AUDIT_DEFAULTS = {
  minimumRuns: 10,
  staleAfterDays: 30,
  quarantineStaleDays: 14,
} as const;

export const SUITE_AUDIT_LABELS: Record<SuiteAuditFindingKind, string> = {
  "never-run": "Never run",
  "never-failed": "Never failed",
  stale: "Not run recently",
  "no-assertions": "No assertions",
  "assertion-free-coverage": "Only proves it responded",
  "long-quarantined": "Quarantined and forgotten",
  disabled: "Disabled",
};

/** Kinds that credit nothing beyond "a response arrived". */
const WEAK_ASSERTION_KINDS = new Set([
  "status-equals",
  "status-in",
  "status-class",
  "status-between",
  "body-path-exists",
  "response-time-under",
]);

function daysBetween(later: Date, earlier: Date): number {
  return Math.floor((later.getTime() - earlier.getTime()) / 86_400_000);
}

export function auditSuite(input: SuiteAuditInput): SuiteAuditReport {
  const now = input.now ?? new Date();
  const minimumRuns = input.minimumRuns ?? SUITE_AUDIT_DEFAULTS.minimumRuns;
  const staleAfterDays = input.staleAfterDays ?? SUITE_AUDIT_DEFAULTS.staleAfterDays;
  const quarantineStaleDays =
    input.quarantineStaleDays ?? SUITE_AUDIT_DEFAULTS.quarantineStaleDays;

  const appearances = new Map<string, { runs: number; failures: number; lastSeen?: string }>();
  for (const run of input.runs) {
    for (const result of run.results) {
      if (result.status === "skipped") continue;
      const entry = appearances.get(result.testCaseId) ?? { runs: 0, failures: 0 };
      entry.runs += 1;
      if (result.status === "failed" || result.status === "error") entry.failures += 1;
      const seenAt = result.completedAt || run.startedAt;
      if (!entry.lastSeen || seenAt > entry.lastSeen) entry.lastSeen = seenAt;
      appearances.set(result.testCaseId, entry);
    }
  }

  const quarantined = new Map(
    (input.quarantine ?? []).map((entry) => [entry.testCaseId, entry])
  );
  const findings: SuiteAuditFinding[] = [];

  for (const testCase of [...input.testCases].sort((left, right) =>
    compareCodeUnits(left.id, right.id)
  )) {
    const seen = appearances.get(testCase.id);
    const base = { testCaseId: testCase.id, testCaseName: testCase.name };

    const quarantineEntry = quarantined.get(testCase.id);
    if (quarantineEntry) {
      const age = quarantineAgeDays(quarantineEntry, now);
      if (age >= quarantineStaleDays) {
        findings.push({
          ...base,
          kind: "long-quarantined",
          detail: `Quarantined ${age} day(s) ago: ${quarantineEntry.reason}`,
          question: "Has this been fixed, or should the test be deleted?",
        });
      }
      // A quarantined case is expected to look neglected; the remaining
      // findings would only repeat that.
      continue;
    }

    if (!testCase.enabled) {
      findings.push({
        ...base,
        kind: "disabled",
        detail: "Disabled, so it contributes nothing to coverage or the gate.",
        question: "Enable it, or delete it?",
      });
      continue;
    }

    const enabledAssertions = testCase.assertions.filter((assertion) => assertion.enabled);
    if (enabledAssertions.length === 0) {
      findings.push({
        ...base,
        kind: "no-assertions",
        detail: "Sends a request and checks nothing.",
        question: "What was this meant to prove?",
      });
    } else if (enabledAssertions.every((assertion) => WEAK_ASSERTION_KINDS.has(assertion.kind))) {
      findings.push({
        ...base,
        kind: "assertion-free-coverage",
        detail: "Only asserts status, presence, or timing — nothing about the data.",
        question: "Would a wrong response still pass this test?",
      });
    }

    if (!seen) {
      findings.push({
        ...base,
        kind: "never-run",
        detail: "Has not appeared in any retained run.",
        question: "Is it in a suite anyone runs?",
      });
      continue;
    }

    if (seen.lastSeen) {
      const age = daysBetween(now, new Date(seen.lastSeen));
      if (age >= staleAfterDays) {
        findings.push({
          ...base,
          kind: "stale",
          detail: `Last ran ${age} day(s) ago.`,
          question: "Does it still reflect how this endpoint is used?",
        });
      }
    }

    // "Never failed" is only meaningful with enough runs behind it. Below the
    // threshold it says more about the history than about the test.
    if (seen.runs >= minimumRuns && seen.failures === 0) {
      findings.push({
        ...base,
        kind: "never-failed",
        detail: `Passed in all ${seen.runs} runs it appeared in.`,
        question: "Would it catch a real regression, or is it asserting the obvious?",
      });
    }
  }

  return {
    schemaVersion: 1,
    findings,
    reviewedCases: input.testCases.length,
    runsConsidered: input.runs.length,
    sufficientHistory: input.runs.length >= minimumRuns,
  };
}

export function countAuditFindings(
  report: SuiteAuditReport
): Record<SuiteAuditFindingKind, number> {
  const counts = Object.fromEntries(
    SUITE_AUDIT_FINDINGS.map((kind) => [kind, 0])
  ) as Record<SuiteAuditFindingKind, number>;
  for (const finding of report.findings) counts[finding.kind] += 1;
  return counts;
}
