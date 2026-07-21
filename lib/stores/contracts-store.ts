import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SavedContract } from "@/components/dashboard/types";
import { safeJSONStorage } from "./safe-storage";

type ContractsState = {
  contracts: SavedContract[];
  addContract: (
    contract: Omit<SavedContract, "id" | "createdAt">
  ) => { ok: true; id: string } | { ok: false; error: string };
  updateContract: (
    id: string,
    patch: Partial<Pick<SavedContract, "name" | "address" | "chainId" | "abi">>
  ) => void;
  removeContract: (id: string) => void;
  getById: (id: string) => SavedContract | undefined;
};

export const useContractsStore = create<ContractsState>()(
  persist(
    (set, get) => ({
      contracts: [],
      addContract: (contract) => {
        const id = crypto.randomUUID();
        set((state) => ({
          contracts: [
            ...state.contracts,
            { ...contract, id, createdAt: Date.now() },
          ],
        }));
        return { ok: true, id };
      },
      updateContract: (id, patch) =>
        set((state) => ({
          contracts: state.contracts.map((c) =>
            c.id === id ? { ...c, ...patch } : c
          ),
        })),
      removeContract: (id) =>
        set((state) => ({
          contracts: state.contracts.filter((c) => c.id !== id),
        })),
      getById: (id) => get().contracts.find((c) => c.id === id),
    }),
    { name: "ct-contracts", storage: safeJSONStorage() }
  )
);
