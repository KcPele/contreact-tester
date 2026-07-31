import { compareCodeUnits } from "./deterministic-order";
import type { FlakyTestAnalysis } from "./history-analytics";

/**
 * Quarantine lifecycle for flaky tests.
 *
 * Detecting flakiness is not enough on its own: a test that fails
 * intermittently either blocks every merge or gets deleted, and both outcomes
 * lose the signal. Quarantine is the third option — the test keeps running and
 * stays visible, but stops failing the gate until someone decides it is fixed.
 *
 * Two rules make this safe rather than a way to hide problems:
 * exit is always explicit, and quarantine age is tracked so an entry cannot be
 * quietly forgotten.
 */

export type QuarantineEntry = {
  testCaseId: string;
  reason: string;
  quarantinedAt: string;
  /** Who or what quarantined it, for audit. */
  quarantinedBy?: string;
};

export type QuarantineView = {
  entry: QuarantineEntry;
  name: string;
  ageDays: number;
  /** Stale entries are the ones nobody has revisited. */
  stale: boolean;
  /** Current flake evidence, when the test still has enough history. */
  analysis?: FlakyTestAnalysis;
  /** True when recent history no longer shows flakiness. */
  readyToRelease: boolean;
};

export const DEFAULT_STALE_AFTER_DAYS = 14;

export function quarantineAgeDays(entry: QuarantineEntry, now: Date): number {
  const quarantined = Date.parse(entry.quarantinedAt);
  if (!Number.isFinite(quarantined)) return 0;
  const elapsed = now.getTime() - quarantined;
  return elapsed <= 0 ? 0 : Math.floor(elapsed / 86_400_000);
}

/**
 * Excludes quarantined cases from a gate decision.
 *
 * Their results are still reported — they are simply not allowed to decide
 * pass or fail, which is the entire point of quarantining rather than skipping.
 */
export function gateExcludes(
  quarantined: readonly QuarantineEntry[],
  testCaseId: string
): boolean {
  return quarantined.some((entry) => entry.testCaseId === testCaseId);
}

export function buildQuarantineViews(input: {
  entries: readonly QuarantineEntry[];
  analyses: readonly FlakyTestAnalysis[];
  names: ReadonlyMap<string, string>;
  now: Date;
  staleAfterDays?: number;
}): QuarantineView[] {
  const staleAfter = input.staleAfterDays ?? DEFAULT_STALE_AFTER_DAYS;
  const byId = new Map(input.analyses.map((entry) => [entry.testCaseId, entry]));

  return [...input.entries]
    .sort((left, right) => compareCodeUnits(left.testCaseId, right.testCaseId))
    .map((entry) => {
      const analysis = byId.get(entry.testCaseId);
      const ageDays = quarantineAgeDays(entry, input.now);
      return {
        entry,
        name: input.names.get(entry.testCaseId) ?? entry.testCaseId,
        ageDays,
        stale: ageDays >= staleAfter,
        ...(analysis ? { analysis } : {}),
        // Only a confident non-flaky reading suggests release; absent evidence
        // is not evidence of stability.
        readyToRelease: analysis !== undefined
          && !analysis.flaky
          && analysis.confidence !== "insufficient",
      };
    });
}

export type GateSummary = {
  total: number;
  failing: number;
  /** Failures attributable to quarantined tests, excluded from the verdict. */
  quarantinedFailures: number;
  passed: boolean;
};

/**
 * The gate verdict for a set of case results.
 *
 * A quarantined failure is counted and shown but does not fail the gate, so a
 * report never claims a clean run when something actually failed.
 */
export function summarizeGate(
  results: readonly { testCaseId: string; status: string }[],
  quarantined: readonly QuarantineEntry[]
): GateSummary {
  let failing = 0;
  let quarantinedFailures = 0;

  for (const result of results) {
    if (result.status !== "failed" && result.status !== "error") continue;
    if (gateExcludes(quarantined, result.testCaseId)) quarantinedFailures += 1;
    else failing += 1;
  }

  return {
    total: results.length,
    failing,
    quarantinedFailures,
    passed: failing === 0,
  };
}
