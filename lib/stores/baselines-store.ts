import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  approveRunBaseline,
  type ApprovedRunBaseline,
} from "@/lib/testing/baselines";
import {
  DEFAULT_RETENTION,
  normalizeRetention,
  type RetentionPolicy,
} from "@/lib/testing/retention";
import type { ApiTestRun } from "@/lib/testing/types";
import { safeJSONStorage } from "./safe-storage";

/**
 * Approved baselines and the retention policy, per backend.
 *
 * They live together because they are coupled: an approved baseline pins its
 * run against eviction, so the thing that decides what to delete has to know
 * what has been deliberately kept.
 *
 * A baseline stores its own immutable snapshot of the run as well as the id.
 * The snapshot is what makes it a baseline — comparison must not silently
 * change because history was pruned or a run was re-recorded.
 */
type BaselineState = {
  baselines: Record<string, ApprovedRunBaseline>;
  retention: Record<string, RetentionPolicy>;
  approve: (run: ApiTestRun, input: { approvedBy: string; reason?: string }) => string;
  revoke: (backendId: string) => void;
  setRetention: (backendId: string, policy: Partial<RetentionPolicy>) => void;
  retentionFor: (backendId: string) => RetentionPolicy;
  baselineFor: (backendId: string) => ApprovedRunBaseline | undefined;
};

export const useBaselinesStore = create<BaselineState>()(
  persist(
    (set, get) => ({
      baselines: {},
      retention: {},

      approve: (run, input) => {
        const baselineId = crypto.randomUUID();
        const previous = get().baselines[run.backendId];
        const baseline = approveRunBaseline(run, {
          baselineId,
          approvedBy: input.approvedBy,
          approvedAt: new Date().toISOString(),
          source: "manual",
          ...(input.reason ? { reason: input.reason } : {}),
          ...(previous ? { supersedesBaselineId: previous.id } : {}),
        });
        set((state) => ({
          baselines: { ...state.baselines, [run.backendId]: baseline },
        }));
        return baselineId;
      },

      revoke: (backendId) =>
        set((state) => {
          const baselines = { ...state.baselines };
          delete baselines[backendId];
          return { baselines };
        }),

      setRetention: (backendId, policy) =>
        set((state) => ({
          retention: {
            ...state.retention,
            [backendId]: normalizeRetention({
              ...(state.retention[backendId] ?? DEFAULT_RETENTION),
              ...policy,
            }),
          },
        })),

      retentionFor: (backendId) => get().retention[backendId] ?? DEFAULT_RETENTION,
      baselineFor: (backendId) => get().baselines[backendId],
    }),
    {
      name: "ct-baselines",
      storage: safeJSONStorage(),
      partialize: (state) => ({ baselines: state.baselines, retention: state.retention }),
    }
  )
);

/** Run ids that retention must never evict. */
export function pinnedRunIds(baselines: Record<string, ApprovedRunBaseline>): Set<string> {
  return new Set(Object.values(baselines).map((baseline) => baseline.runId));
}
