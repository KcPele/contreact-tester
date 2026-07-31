import { describe, expect, it } from "vitest";
import {
  applyRetention,
  DEFAULT_RETENTION,
  normalizeRetention,
  RETENTION_LIMITS,
} from "./retention";
import type { ApiTestRun } from "./types";

const NOW = new Date("2026-07-31T00:00:00.000Z");

function run(id: string, backendId = "b-1", daysAgo = 0): ApiTestRun {
  return {
    id,
    backendId,
    startedAt: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(),
  } as ApiTestRun;
}

describe("normalizeRetention", () => {
  it("clamps run counts into the supported range", () => {
    expect(normalizeRetention({ maxRunsPerBackend: 1 }).maxRunsPerBackend)
      .toBe(RETENTION_LIMITS.minRuns);
    expect(normalizeRetention({ maxRunsPerBackend: 10_000 }).maxRunsPerBackend)
      .toBe(RETENTION_LIMITS.maxRuns);
  });

  it("treats a negative age as disabled rather than as an error", () => {
    expect(normalizeRetention({ maxAgeDays: -5 }).maxAgeDays).toBe(0);
  });

  it("falls back to the default for non-numeric input", () => {
    expect(normalizeRetention({ maxRunsPerBackend: Number.NaN }))
      .toMatchObject({ maxRunsPerBackend: DEFAULT_RETENTION.maxRunsPerBackend });
  });
});

describe("applyRetention — count", () => {
  it("keeps the newest runs up to the limit", () => {
    const runs = [run("a"), run("b"), run("c")];

    const result = applyRetention(runs, { maxRunsPerBackend: 2, maxAgeDays: 0 }, { now: NOW });

    expect(result.kept.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(result.evicted).toEqual(["c"]);
  });

  it("counts per backend, so a busy backend cannot flush a quiet one", () => {
    const runs = [
      run("a1", "busy"), run("a2", "busy"), run("a3", "busy"),
      run("b1", "quiet"),
    ];

    const result = applyRetention(runs, { maxRunsPerBackend: 2, maxAgeDays: 0 }, { now: NOW });

    expect(result.kept.map((entry) => entry.id)).toEqual(["a1", "a2", "b1"]);
  });

  it("preserves input order rather than re-sorting history", () => {
    const runs = [run("newest"), run("older"), run("oldest")];

    const result = applyRetention(runs, DEFAULT_RETENTION, { now: NOW });

    expect(result.kept.map((entry) => entry.id)).toEqual(["newest", "older", "oldest"]);
  });
});

describe("applyRetention — age", () => {
  it("drops runs past the age cutoff", () => {
    const runs = [run("fresh", "b-1", 1), run("stale", "b-1", 40)];

    const result = applyRetention(runs, { maxRunsPerBackend: 50, maxAgeDays: 30 }, { now: NOW });

    expect(result.kept.map((entry) => entry.id)).toEqual(["fresh"]);
    expect(result.evicted).toEqual(["stale"]);
  });

  it("disables age eviction at zero", () => {
    const runs = [run("ancient", "b-1", 5_000)];

    expect(applyRetention(runs, { maxRunsPerBackend: 50, maxAgeDays: 0 }, { now: NOW }).kept)
      .toHaveLength(1);
  });

  it("treats an unparseable timestamp as ancient rather than crashing", () => {
    const broken = { id: "x", backendId: "b-1", startedAt: "nonsense" } as ApiTestRun;

    const result = applyRetention([broken], { maxRunsPerBackend: 50, maxAgeDays: 1 }, { now: NOW });

    expect(result.evicted).toEqual(["x"]);
  });
});

describe("applyRetention — pinned baselines", () => {
  it("never evicts a run an approved baseline depends on", () => {
    const runs = [run("a"), run("b"), run("pinned")];

    const result = applyRetention(
      runs,
      { maxRunsPerBackend: 2, maxAgeDays: 0 },
      { now: NOW, pinnedRunIds: new Set(["pinned"]) }
    );

    expect(result.kept.map((entry) => entry.id)).toEqual(["a", "b", "pinned"]);
    expect(result.evicted).toEqual([]);
  });

  it("keeps a pinned run past the age cutoff too", () => {
    const runs = [run("ancient", "b-1", 900)];

    const result = applyRetention(
      runs,
      { maxRunsPerBackend: 50, maxAgeDays: 30 },
      { now: NOW, pinnedRunIds: new Set(["ancient"]) }
    );

    expect(result.kept).toHaveLength(1);
  });

  it("does not let a pinned run consume another run's quota", () => {
    const runs = [run("pinned"), run("a"), run("b"), run("c")];

    const result = applyRetention(
      runs,
      { maxRunsPerBackend: 2, maxAgeDays: 0 },
      { now: NOW, pinnedRunIds: new Set(["pinned"]) }
    );

    // Two unpinned runs still fit, on top of the pinned one.
    expect(result.kept.map((entry) => entry.id)).toEqual(["pinned", "a", "b"]);
  });
});
