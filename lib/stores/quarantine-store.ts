import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { QuarantineEntry } from "@/lib/testing/quarantine";
import { safeJSONStorage } from "./safe-storage";

/**
 * Quarantined test cases, scoped per backend.
 *
 * Entry and exit are both explicit actions: nothing enters quarantine because a
 * heuristic said so, and nothing leaves because time passed. That is what keeps
 * the list an accountable record rather than a place failures go to be
 * forgotten.
 */
/**
 * One shared empty array for backends with no entries. A fresh `[]` per read
 * would make every selector return a new reference and re-render forever.
 */
const NO_ENTRIES: readonly QuarantineEntry[] = Object.freeze([]);

type QuarantineState = {
  byBackend: Record<string, QuarantineEntry[]>;
  quarantine: (backendId: string, entry: Omit<QuarantineEntry, "quarantinedAt">) => void;
  release: (backendId: string, testCaseId: string) => void;
  entriesFor: (backendId: string) => QuarantineEntry[];
};

export const useQuarantineStore = create<QuarantineState>()(
  persist(
    (set, get) => ({
      byBackend: {},

      quarantine: (backendId, entry) =>
        set((state) => {
          const current = state.byBackend[backendId] ?? [];
          // Re-quarantining an existing entry updates its reason but keeps the
          // original timestamp, so age reflects how long the problem has run.
          const existing = current.find((item) => item.testCaseId === entry.testCaseId);
          const next: QuarantineEntry = existing
            ? { ...existing, reason: entry.reason.trim() || existing.reason }
            : {
                ...entry,
                reason: entry.reason.trim() || "No reason given",
                quarantinedAt: new Date().toISOString(),
              };
          return {
            byBackend: {
              ...state.byBackend,
              [backendId]: [
                ...current.filter((item) => item.testCaseId !== entry.testCaseId),
                next,
              ],
            },
          };
        }),

      release: (backendId, testCaseId) =>
        set((state) => ({
          byBackend: {
            ...state.byBackend,
            [backendId]: (state.byBackend[backendId] ?? []).filter(
              (item) => item.testCaseId !== testCaseId
            ),
          },
        })),

      entriesFor: (backendId) => get().byBackend[backendId] ?? (NO_ENTRIES as QuarantineEntry[]),
    }),
    {
      name: "ct-quarantine",
      storage: safeJSONStorage(),
      partialize: (state) => ({ byBackend: state.byBackend }),
    }
  )
);

/** Stable selector so components re-render only on their backend's changes. */
export function selectQuarantine(
  state: QuarantineState,
  backendId: string
): QuarantineEntry[] {
  return state.byBackend[backendId] ?? (NO_ENTRIES as QuarantineEntry[]);
}
