import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Binding = {
  endpointId: string;
  /** Dot path inside the endpoint's response, e.g. "data.signature". */
  responsePath: string;
};

type BindingsState = {
  /** Raw input values keyed by InputKey (contractId:signature:path). */
  values: Record<string, string>;
  /** Drag bindings: input ← endpoint response field. Persisted. */
  bindings: Record<string, Binding>;
  /** Row counts for dynamic array params, keyed by InputKey of the array node. */
  arrayCounts: Record<string, number>;
  setValue: (key: string, value: string) => void;
  setBinding: (key: string, binding: Binding) => void;
  clearBinding: (key: string) => void;
  setArrayCount: (key: string, count: number) => void;
  /** Re-resolve every binding for an endpoint against a fresh response. */
  applyEndpointResponse: (
    endpointId: string,
    resolve: (responsePath: string) => unknown
  ) => void;
};

export const useBindingsStore = create<BindingsState>()(
  persist(
    (set, get) => ({
      values: {},
      bindings: {},
      arrayCounts: {},
      setValue: (key, value) =>
        set((s) => ({ values: { ...s.values, [key]: value } })),
      setBinding: (key, binding) =>
        set((s) => ({ bindings: { ...s.bindings, [key]: binding } })),
      clearBinding: (key) =>
        set((s) => {
          const next = { ...s.bindings };
          delete next[key];
          return { bindings: next };
        }),
      setArrayCount: (key, count) =>
        set((s) => ({ arrayCounts: { ...s.arrayCounts, [key]: count } })),
      applyEndpointResponse: (endpointId, resolve) => {
        const { bindings, values } = get();
        const nextValues = { ...values };
        for (const [key, binding] of Object.entries(bindings)) {
          if (binding.endpointId !== endpointId) continue;
          const value = resolve(binding.responsePath);
          if (value === undefined || value === null) continue;
          nextValues[key] =
            typeof value === "object" ? JSON.stringify(value) : String(value);
        }
        set({ values: nextValues });
      },
    }),
    {
      name: "ct-bindings",
      partialize: (state) => ({
        bindings: state.bindings,
        arrayCounts: state.arrayCounts,
      }),
    }
  )
);
