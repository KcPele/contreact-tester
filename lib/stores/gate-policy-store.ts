import { create } from "zustand";
import { persist } from "zustand/middleware";
import { stableHash } from "@/lib/swagger/hash";
import type { AggregateAssertion } from "@/lib/testing/aggregate-assertions";
import { validateAggregateAssertion } from "@/lib/testing/aggregate-schema";
import { safeJSONStorage } from "./safe-storage";

/**
 * Run-level thresholds, scoped per backend.
 *
 * These are the criteria a pipeline blocks on, so they are validated on the way
 * in with the same schema the manifest and the CLI use. A threshold that the
 * app accepts but CI rejects would be discovered at the worst possible moment.
 */

export type GatePolicySaveResult =
  | { ok: true; assertion: AggregateAssertion }
  | { ok: false; errors: Array<{ path: string; message: string }> };

/**
 * One shared empty array for backends with no thresholds. A fresh `[]` per read
 * would make every selector return a new reference and re-render forever.
 */
const NO_ASSERTIONS: readonly AggregateAssertion[] = Object.freeze([]);

type GatePolicyState = {
  byBackend: Record<string, AggregateAssertion[]>;
  save: (backendId: string, assertion: Omit<AggregateAssertion, "id"> & { id?: string }) => GatePolicySaveResult;
  remove: (backendId: string, assertionId: string) => void;
  setEnabled: (backendId: string, assertionId: string, enabled: boolean) => void;
  assertionsFor: (backendId: string) => AggregateAssertion[];
};

function nextId(backendId: string, assertion: { kind: string; label: string }): string {
  return `threshold-${stableHash(`${backendId}:${assertion.kind}:${assertion.label}`)}`;
}

export const useGatePolicyStore = create<GatePolicyState>()(
  persist(
    (set, get) => ({
      byBackend: {},

      save: (backendId, input) => {
        const candidate = { ...input, id: input.id ?? nextId(backendId, input) };
        const validated = validateAggregateAssertion(candidate);
        if (!validated.ok) return validated;
        set((state) => {
          const current = state.byBackend[backendId] ?? [];
          const exists = current.some((entry) => entry.id === validated.assertion.id);
          return {
            byBackend: {
              ...state.byBackend,
              [backendId]: exists
                ? current.map((entry) =>
                    entry.id === validated.assertion.id ? validated.assertion : entry
                  )
                : [...current, validated.assertion],
            },
          };
        });
        return validated;
      },

      remove: (backendId, assertionId) =>
        set((state) => ({
          byBackend: {
            ...state.byBackend,
            [backendId]: (state.byBackend[backendId] ?? []).filter(
              (entry) => entry.id !== assertionId
            ),
          },
        })),

      setEnabled: (backendId, assertionId, enabled) =>
        set((state) => ({
          byBackend: {
            ...state.byBackend,
            [backendId]: (state.byBackend[backendId] ?? []).map((entry) =>
              entry.id === assertionId ? { ...entry, enabled } : entry
            ),
          },
        })),

      assertionsFor: (backendId) =>
        get().byBackend[backendId] ?? (NO_ASSERTIONS as AggregateAssertion[]),
    }),
    {
      name: "ct-gate-policy",
      storage: safeJSONStorage(),
      partialize: (state) => ({ byBackend: state.byBackend }),
      // Anything already stored is re-validated on load: a threshold hand-edited
      // in local storage must not reach a gate unchecked.
      merge: (persisted, current) => {
        const incoming = (persisted as { byBackend?: Record<string, unknown[]> })?.byBackend ?? {};
        const byBackend: Record<string, AggregateAssertion[]> = {};
        for (const [backendId, entries] of Object.entries(incoming)) {
          const valid = (Array.isArray(entries) ? entries : []).flatMap((entry) => {
            const result = validateAggregateAssertion(entry);
            return result.ok ? [result.assertion] : [];
          });
          if (valid.length > 0) byBackend[backendId] = valid;
        }
        return { ...current, byBackend };
      },
    }
  )
);

export function selectGateAssertions(
  state: GatePolicyState,
  backendId: string
): AggregateAssertion[] {
  return state.byBackend[backendId] ?? (NO_ASSERTIONS as AggregateAssertion[]);
}

/**
 * Defaults offered when a backend has no thresholds yet.
 *
 * They are deliberately loose. A gate that fires on its first run gets turned
 * off, so the starting point is "obviously broken" rather than "aspirational".
 */
export const SUGGESTED_THRESHOLDS: Array<Omit<AggregateAssertion, "id">> = [
  {
    kind: "pass-rate-at-least",
    label: "Pass rate at least 100%",
    enabled: true,
    config: { basisPoints: 10_000 },
  },
  {
    kind: "latency-percentile-under",
    label: "p95 under 2s",
    enabled: true,
    config: { percentile: 95, maxMs: 2_000 },
  },
  {
    kind: "undocumented-findings-at-most",
    label: "No undocumented behaviour",
    enabled: false,
    config: { count: 0 },
  },
];
