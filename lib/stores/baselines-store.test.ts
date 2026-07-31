import { beforeEach, describe, expect, it } from "vitest";
import type { ApiTestRun } from "@/lib/testing/types";
import { DEFAULT_RETENTION, RETENTION_LIMITS } from "@/lib/testing/retention";
import { pinnedRunIds, useBaselinesStore } from "./baselines-store";

function run(id: string, backendId = "b-1"): ApiTestRun {
  return {
    id,
    backendId,
    name: `run ${id}`,
    trigger: "manual",
    status: "passed",
    startedAt: "2026-07-30T00:00:00.000Z",
    total: 2, passed: 2, failed: 0, errors: 0, skipped: 0,
    results: [],
  } as ApiTestRun;
}

beforeEach(() => {
  useBaselinesStore.setState({ baselines: {}, retention: {} });
});

describe("baseline approval", () => {
  it("stores an immutable snapshot, not just a run id", () => {
    useBaselinesStore.getState().approve(run("r-1"), { approvedBy: "ada" });

    const baseline = useBaselinesStore.getState().baselineFor("b-1");
    expect(baseline).toMatchObject({ runId: "r-1", backendId: "b-1" });
    expect(baseline?.snapshot.id).toBe("r-1");
    expect(Object.isFrozen(baseline?.snapshot)).toBe(true);
  });

  it("records who approved it and why", () => {
    useBaselinesStore.getState().approve(run("r-1"), {
      approvedBy: "ada",
      reason: "release candidate",
    });

    expect(useBaselinesStore.getState().baselineFor("b-1")?.approval).toMatchObject({
      approvedBy: "ada",
      reason: "release candidate",
      source: "manual",
    });
  });

  it("supersedes the previous baseline rather than losing the chain", () => {
    const store = useBaselinesStore.getState();
    const first = store.approve(run("r-1"), { approvedBy: "ada" });
    useBaselinesStore.getState().approve(run("r-2"), { approvedBy: "ada" });

    const baseline = useBaselinesStore.getState().baselineFor("b-1");
    expect(baseline?.runId).toBe("r-2");
    expect(baseline?.approval.supersedesBaselineId).toBe(first);
  });

  it("keeps one baseline per backend, independently", () => {
    const store = useBaselinesStore.getState();
    store.approve(run("r-1", "b-1"), { approvedBy: "ada" });
    useBaselinesStore.getState().approve(run("r-2", "b-2"), { approvedBy: "ada" });

    expect(useBaselinesStore.getState().baselineFor("b-1")?.runId).toBe("r-1");
    expect(useBaselinesStore.getState().baselineFor("b-2")?.runId).toBe("r-2");
  });

  it("revokes only the named backend's baseline", () => {
    const store = useBaselinesStore.getState();
    store.approve(run("r-1", "b-1"), { approvedBy: "ada" });
    useBaselinesStore.getState().approve(run("r-2", "b-2"), { approvedBy: "ada" });

    useBaselinesStore.getState().revoke("b-1");

    expect(useBaselinesStore.getState().baselineFor("b-1")).toBeUndefined();
    expect(useBaselinesStore.getState().baselineFor("b-2")).toBeDefined();
  });
});

describe("retention policy", () => {
  it("defaults until a backend sets its own", () => {
    expect(useBaselinesStore.getState().retentionFor("b-1")).toEqual(DEFAULT_RETENTION);
  });

  it("clamps an out-of-range policy instead of storing it", () => {
    useBaselinesStore.getState().setRetention("b-1", { maxRunsPerBackend: 100_000 });

    expect(useBaselinesStore.getState().retentionFor("b-1").maxRunsPerBackend)
      .toBe(RETENTION_LIMITS.maxRuns);
  });

  it("merges a partial update onto the existing policy", () => {
    const store = useBaselinesStore.getState();
    store.setRetention("b-1", { maxRunsPerBackend: 20 });
    useBaselinesStore.getState().setRetention("b-1", { maxAgeDays: 30 });

    expect(useBaselinesStore.getState().retentionFor("b-1"))
      .toEqual({ maxRunsPerBackend: 20, maxAgeDays: 30 });
  });
});

describe("pinnedRunIds", () => {
  it("lists every run a baseline depends on", () => {
    const store = useBaselinesStore.getState();
    store.approve(run("r-1", "b-1"), { approvedBy: "ada" });
    useBaselinesStore.getState().approve(run("r-9", "b-2"), { approvedBy: "ada" });

    expect(pinnedRunIds(useBaselinesStore.getState().baselines))
      .toEqual(new Set(["r-1", "r-9"]));
  });

  it("is empty when nothing is approved", () => {
    expect(pinnedRunIds({})).toEqual(new Set());
  });
});
