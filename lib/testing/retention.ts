import type { ApiTestRun } from "./types";

/**
 * Run retention.
 *
 * History is bounded because a browser store is not an archive, but bounding it
 * naively loses evidence someone deliberately kept. Two rules follow from that:
 * a run pinned as an approved baseline is **never** evicted, and retention is
 * applied per backend so a busy backend cannot flush a quiet one's history.
 */

export type RetentionPolicy = {
  /** Runs kept per backend, newest first. */
  maxRunsPerBackend: number;
  /** Runs older than this are dropped; 0 disables age-based eviction. */
  maxAgeDays: number;
};

export const DEFAULT_RETENTION: RetentionPolicy = {
  maxRunsPerBackend: 50,
  maxAgeDays: 0,
};

export const RETENTION_LIMITS = {
  minRuns: 5,
  maxRuns: 500,
  maxAgeDays: 365,
} as const;

export function normalizeRetention(policy: Partial<RetentionPolicy>): RetentionPolicy {
  const runs = Number.isFinite(policy.maxRunsPerBackend)
    ? Math.round(policy.maxRunsPerBackend as number)
    : DEFAULT_RETENTION.maxRunsPerBackend;
  const age = Number.isFinite(policy.maxAgeDays)
    ? Math.round(policy.maxAgeDays as number)
    : DEFAULT_RETENTION.maxAgeDays;
  return {
    maxRunsPerBackend: Math.min(
      RETENTION_LIMITS.maxRuns,
      Math.max(RETENTION_LIMITS.minRuns, runs)
    ),
    maxAgeDays: Math.min(RETENTION_LIMITS.maxAgeDays, Math.max(0, age)),
  };
}

function startedAt(run: ApiTestRun): number {
  const parsed = Date.parse(run.startedAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

export type RetentionResult = {
  kept: ApiTestRun[];
  /** Ids dropped, so a caller can report what retention removed. */
  evicted: string[];
};

/**
 * Applies the policy across every backend at once.
 *
 * `pinnedRunIds` are the runs an approved baseline depends on. Evicting one
 * would leave a baseline pointing at nothing and quietly break comparison, so
 * they survive regardless of count or age.
 */
export function applyRetention(
  runs: readonly ApiTestRun[],
  policy: RetentionPolicy,
  options: { pinnedRunIds?: ReadonlySet<string>; now?: Date } = {}
): RetentionResult {
  const pinned = options.pinnedRunIds ?? new Set<string>();
  const now = (options.now ?? new Date()).getTime();
  const cutoff = policy.maxAgeDays > 0
    ? now - policy.maxAgeDays * 86_400_000
    : Number.NEGATIVE_INFINITY;

  const perBackend = new Map<string, number>();
  const kept: ApiTestRun[] = [];
  const evicted: string[] = [];

  // Input order is newest-first everywhere in the store; sorting here would
  // reorder history that other code depends on.
  for (const run of runs) {
    if (pinned.has(run.id)) {
      kept.push(run);
      continue;
    }
    if (startedAt(run) < cutoff) {
      evicted.push(run.id);
      continue;
    }
    const seen = perBackend.get(run.backendId) ?? 0;
    if (seen >= policy.maxRunsPerBackend) {
      evicted.push(run.id);
      continue;
    }
    perBackend.set(run.backendId, seen + 1);
    kept.push(run);
  }

  return { kept, evicted };
}
