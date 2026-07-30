import { create } from "zustand";
import { persist } from "zustand/middleware";
import { safeJSONStorage } from "./safe-storage";

/**
 * Per-contract RPC target overrides — a fork or virtual-network URL used
 * instead of the chain's default public RPC when running contract tests.
 * Host-only is recorded in run evidence because URLs can carry API keys.
 */
type ContractRpcState = {
  overrides: Record<string, string>;
  setOverride: (contractId: string, rpcUrl: string) => void;
  clearOverride: (contractId: string) => void;
};

export const useContractRpcStore = create<ContractRpcState>()(
  persist(
    (set) => ({
      overrides: {},
      setOverride: (contractId, rpcUrl) =>
        set((state) => ({
          overrides: { ...state.overrides, [contractId]: rpcUrl.trim() },
        })),
      clearOverride: (contractId) =>
        set((state) => {
          const overrides = { ...state.overrides };
          delete overrides[contractId];
          return { overrides };
        }),
    }),
    { name: "ct-contract-rpc", storage: safeJSONStorage() }
  )
);

/** Validate an RPC override URL. Returns an error message or null. */
export function validateRpcUrl(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === "") return "Enter an RPC URL";
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return "Must be an http(s) URL";
    }
    return null;
  } catch {
    return "Not a valid URL";
  }
}
