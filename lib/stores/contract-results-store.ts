import { create } from "zustand";

export type ContractResult = { data: unknown; at: number };

/** resultKey = `${contractId}:${fnSignature}` */
type ContractResultsState = {
  results: Record<string, ContractResult>;
  /** contractId → timestamp of the last confirmed write (drives refetches). */
  writeConfirmedAt: Record<string, number>;
  setResult: (key: string, data: unknown) => void;
  markWriteConfirmed: (contractId: string) => void;
};

export const useContractResultsStore = create<ContractResultsState>()(
  (set) => ({
    results: {},
    writeConfirmedAt: {},
    setResult: (key, data) =>
      set((s) => ({
        results: { ...s.results, [key]: { data, at: Date.now() } },
      })),
    markWriteConfirmed: (contractId) =>
      set((s) => ({
        writeConfirmedAt: { ...s.writeConfirmedAt, [contractId]: Date.now() },
      })),
  })
);

export function resultKey(contractId: string, signature: string): string {
  return `${contractId}:${signature}`;
}
