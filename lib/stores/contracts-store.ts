import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SavedContract } from "@/components/dashboard/types";
import { MAX_CONTRACTS } from "@/components/dashboard/types";

type ContractsState = {
  contracts: SavedContract[];
  addContract: (
    contract: Omit<SavedContract, "id" | "createdAt">
  ) => { ok: true; id: string } | { ok: false; error: string };
  removeContract: (id: string) => void;
  getById: (id: string) => SavedContract | undefined;
};

export const useContractsStore = create<ContractsState>()(
  persist(
    (set, get) => ({
      contracts: [],
      addContract: (contract) => {
        if (get().contracts.length >= MAX_CONTRACTS) {
          return {
            ok: false,
            error: `You can register up to ${MAX_CONTRACTS} contracts. Remove one first.`,
          };
        }
        const id = crypto.randomUUID();
        set((state) => ({
          contracts: [
            ...state.contracts,
            { ...contract, id, createdAt: Date.now() },
          ],
        }));
        return { ok: true, id };
      },
      removeContract: (id) =>
        set((state) => ({
          contracts: state.contracts.filter((c) => c.id !== id),
        })),
      getById: (id) => get().contracts.find((c) => c.id === id),
    }),
    { name: "ct-contracts" }
  )
);
