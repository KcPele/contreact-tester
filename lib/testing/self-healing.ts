import { canonicalStringify } from "./project-manifest/canonical";
import { compareCodeUnits } from "./deterministic-order";
import { normalizeAssertion } from "./assertion-normalization";
import { promoteActualToExpected } from "./assertion-suggestions";
import type {
  AnyApiAssertion,
  ApiTestCase,
  ApiTestRun,
  DeclarativeApiAssertion,
  JsonValue,
} from "./types";

/**
 * Repairs proposed as reviewable diffs, never applied.
 *
 * When an API changes on purpose, a wall of red tells you nothing you did not
 * already know, and fixing it by hand is where the wrong value gets typed in.
 * The mechanical part — "the expectation is now this" — can be computed. The
 * judgement — "that change was intended" — cannot, and is left to a human.
 *
 * Confidence comes from repetition across runs, not from a model. An assertion
 * that failed the same way in every recent run is a contract change; one that
 * failed once with a different value each time is a flaky test, and proposing
 * a new expectation for it would bake the flake in.
 */

export type HealingConfidence = "low" | "medium" | "high";

export type HealingProposal = {
  id: string;
  testCaseId: string;
  testCaseName: string;
  assertionId: string;
  assertionLabel: string;
  /** Assertion as authored today. */
  current: DeclarativeApiAssertion;
  /** Assertion with the observed value adopted. */
  proposed: DeclarativeApiAssertion;
  confidence: HealingConfidence;
  /** How many recent runs showed this exact actual value. */
  consistentRuns: number;
  /** How many recent runs contained this assertion at all. */
  observedRuns: number;
  /** Why the proposal is what it is, in one sentence. */
  reason: string;
};

export type HealingReport = {
  schemaVersion: 1;
  proposals: HealingProposal[];
  /** Failures that changed value between runs, so nothing was proposed. */
  unstable: number;
  /** Failures whose assertion kind has no value to adopt. */
  unsupported: number;
};

export type HealingInput = {
  /** Newest first. More runs give a stronger signal but only recent ones count. */
  runs: readonly ApiTestRun[];
  testCases: readonly ApiTestCase[];
  /** Runs considered. A change is judged against recent history, not all time. */
  window?: number;
};

const DEFAULT_WINDOW = 5;

type Observation = {
  runIndex: number;
  actual: unknown;
};

function assertionKey(testCaseId: string, assertionId: string): string {
  return `${testCaseId}::${assertionId}`;
}

function valueKey(value: unknown): string {
  try {
    return canonicalStringify(value as JsonValue);
  } catch {
    return String(value);
  }
}

/**
 * Repetition, not certainty.
 *
 * "High" means every observation in the window agreed and there was more than
 * one. A single observation can still be proposed, because a change seen once
 * is worth showing — but it is labelled for what it is.
 */
function confidenceFor(consistent: number, observed: number): HealingConfidence {
  if (observed >= 3 && consistent === observed) return "high";
  if (observed >= 2 && consistent === observed) return "medium";
  return "low";
}

function declarative(assertion: AnyApiAssertion): DeclarativeApiAssertion | undefined {
  const normalized = normalizeAssertion(assertion);
  return normalized.ok ? normalized.assertion : undefined;
}

export function proposeHealingChanges(input: HealingInput): HealingReport {
  const window = Math.max(1, input.window ?? DEFAULT_WINDOW);
  const runs = input.runs.slice(0, window);
  const casesById = new Map(input.testCases.map((testCase) => [testCase.id, testCase]));

  const observations = new Map<string, Observation[]>();
  for (const [runIndex, run] of runs.entries()) {
    for (const result of run.results) {
      for (const assertion of result.assertionResults) {
        if (assertion.passed) continue;
        // An assertion with no observed value has nothing to adopt; the case
        // errored before a response, or the kind reports no actual.
        if (assertion.actual === undefined) continue;
        const key = assertionKey(result.testCaseId, assertion.assertionId);
        const existing = observations.get(key) ?? [];
        existing.push({ runIndex, actual: assertion.actual });
        observations.set(key, existing);
      }
    }
  }

  const proposals: HealingProposal[] = [];
  let unstable = 0;
  let unsupported = 0;

  for (const key of [...observations.keys()].sort(compareCodeUnits)) {
    const entries = observations.get(key)!;
    const [testCaseId, assertionId] = key.split("::");
    const testCase = casesById.get(testCaseId);
    if (!testCase) continue;
    const source = testCase.assertions.find((entry) => entry.id === assertionId);
    if (!source) continue;
    const current = declarative(source);
    if (!current) continue;

    // The newest observation is the candidate; older ones only vote on whether
    // it has been stable.
    const newest = entries.reduce((best, entry) =>
      entry.runIndex < best.runIndex ? entry : best
    );
    const newestKey = valueKey(newest.actual);
    const consistent = entries.filter((entry) => valueKey(entry.actual) === newestKey).length;

    if (entries.length > 1 && consistent === 1) {
      // Every run disagreed. Proposing any of these values would pin a flake.
      unstable += 1;
      continue;
    }

    const promoted = promoteActualToExpected(current, newest.actual);
    if (!promoted.ok) {
      unsupported += 1;
      continue;
    }
    if (!promoted.changed) continue;

    const confidence = confidenceFor(consistent, entries.length);
    proposals.push({
      id: `heal-${testCaseId}-${assertionId}`,
      testCaseId,
      testCaseName: testCase.name,
      assertionId,
      assertionLabel: current.label,
      current,
      proposed: promoted.assertion,
      confidence,
      consistentRuns: consistent,
      observedRuns: entries.length,
      reason:
        entries.length === 1
          ? "Seen once. Confirm the change was intended before adopting it."
          : `The same value in ${consistent} of the last ${entries.length} runs that ran this assertion.`,
    });
  }

  return {
    schemaVersion: 1,
    proposals: proposals.sort(
      (left, right) =>
        right.consistentRuns - left.consistentRuns ||
        compareCodeUnits(left.id, right.id)
    ),
    unstable,
    unsupported,
  };
}

/** A readable before/after for one proposal. */
export function describeHealingDiff(proposal: HealingProposal): {
  before: string;
  after: string;
} {
  return {
    before: canonicalStringify(proposal.current.config as JsonValue),
    after: canonicalStringify(proposal.proposed.config as JsonValue),
  };
}

/**
 * Applies chosen proposals to their cases.
 *
 * Nothing here decides *whether* to apply — the caller passes the ids a human
 * selected. A proposal that no longer matches the stored assertion is skipped
 * rather than forced, because the case may have been edited since.
 */
export function applyHealingProposals(
  testCases: readonly ApiTestCase[],
  proposals: readonly HealingProposal[],
  selectedIds: ReadonlySet<string>,
  options: { now?: string } = {}
): { cases: ApiTestCase[]; applied: number; skipped: number } {
  const now = options.now ?? new Date().toISOString();
  const chosen = proposals.filter((proposal) => selectedIds.has(proposal.id));
  const byCase = new Map<string, HealingProposal[]>();
  for (const proposal of chosen) {
    byCase.set(proposal.testCaseId, [...(byCase.get(proposal.testCaseId) ?? []), proposal]);
  }

  let applied = 0;
  let skipped = 0;
  const cases = testCases.map((testCase) => {
    const forCase = byCase.get(testCase.id);
    if (!forCase || forCase.length === 0) return testCase;
    let changed = false;
    const assertions = testCase.assertions.map((assertion) => {
      const proposal = forCase.find((entry) => entry.assertionId === assertion.id);
      if (!proposal) return assertion;
      const current = declarative(assertion);
      if (!current || valueKey(current.config) !== valueKey(proposal.current.config)) {
        skipped += 1;
        return assertion;
      }
      changed = true;
      applied += 1;
      return proposal.proposed;
    });
    return changed ? { ...testCase, assertions, updatedAt: now } : testCase;
  });

  return { cases, applied, skipped };
}
