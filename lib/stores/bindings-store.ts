import { create } from "zustand";
import { persist } from "zustand/middleware";
import { safeJSONStorage } from "./safe-storage";

/**
 * Where a bound value comes from.
 * - endpoint: sourceId = endpointId, path into the Play response
 * - contract: sourceId = `${contractId}:${fnSignature}`, path into the call
 *   result ("" = the whole scalar result)
 */
export type BindingSource = {
  kind: "endpoint" | "contract";
  sourceId: string;
  path: string;
};

/**
 * Target keys (the Record key) use two namespaces:
 * - contract input: `${contractId}:${fnSignature}:${inputPath}`
 * - endpoint body:  `body:${endpointId}:${jsonPath}`
 */
export function bodyTargetKey(endpointId: string, jsonPath: string): string {
  return `body:${endpointId}:${jsonPath}`;
}

export function parseBodyTargetKey(
  key: string
): { endpointId: string; jsonPath: string } | null {
  if (!key.startsWith("body:")) return null;
  const rest = key.slice(5);
  const sep = rest.indexOf(":");
  if (sep === -1) return null;
  return { endpointId: rest.slice(0, sep), jsonPath: rest.slice(sep + 1) };
}

type LegacyBinding = { endpointId: string; responsePath: string };

type BindingsState = {
  /** Raw contract-input values (body values live in the endpoint body text). */
  values: Record<string, string>;
  bindings: Record<string, BindingSource>;
  /** Row counts for dynamic array params, keyed by the array node's InputKey. */
  arrayCounts: Record<string, number>;
  setValue: (key: string, value: string) => void;
  setBinding: (key: string, source: BindingSource) => void;
  clearBinding: (key: string) => void;
  setArrayCount: (key: string, count: number) => void;
};

export const useBindingsStore = create<BindingsState>()(
  persist(
    (set) => ({
      values: {},
      bindings: {},
      arrayCounts: {},
      setValue: (key, value) =>
        set((s) => ({ values: { ...s.values, [key]: value } })),
      setBinding: (key, source) =>
        set((s) => ({ bindings: { ...s.bindings, [key]: source } })),
      clearBinding: (key) =>
        set((s) => {
          const next = { ...s.bindings };
          delete next[key];
          return { bindings: next };
        }),
      setArrayCount: (key, count) =>
        set((s) => ({ arrayCounts: { ...s.arrayCounts, [key]: count } })),
    }),
    {
      name: "ct-bindings",
      storage: safeJSONStorage(),
      version: 1,
      migrate: (persisted, version) => {
        if (version === 0 && persisted && typeof persisted === "object") {
          const old = persisted as {
            bindings?: Record<string, LegacyBinding>;
            arrayCounts?: Record<string, number>;
          };
          const bindings: Record<string, BindingSource> = {};
          for (const [key, b] of Object.entries(old.bindings ?? {})) {
            bindings[key] = {
              kind: "endpoint",
              sourceId: b.endpointId,
              path: b.responsePath,
            };
          }
          return { bindings, arrayCounts: old.arrayCounts ?? {} };
        }
        return persisted as Partial<BindingsState>;
      },
      partialize: (state) => ({
        bindings: state.bindings,
        arrayCounts: state.arrayCounts,
      }),
    }
  )
);
