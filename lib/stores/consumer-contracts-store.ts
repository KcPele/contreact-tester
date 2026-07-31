import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import type { ConsumerContract } from "@/lib/contracts-api/consumer-contract";
import type { Deprecation } from "@/lib/contracts-api/lifecycle";
import { safeJSONStorage } from "./safe-storage";

/**
 * Recorded consumers and declared deprecations, per backend.
 *
 * Both are the team's own decisions about an API's contract, so they live
 * together: "who depends on this" and "what we have promised to remove" are the
 * two halves of the same deploy question.
 */

const MAX_CONSUMERS = 50;
const MAX_DEPRECATIONS = 200;

const expectationSchema = z.object({
  id: z.string(),
  operationKey: z.string(),
  statuses: z.array(z.number().int()).max(50),
  readsPaths: z.array(z.string().max(300)).max(500),
  sendsParameters: z.array(z.string().max(200)).max(200),
  sendsBodyPaths: z.array(z.string().max(300)).max(500),
  observations: z.number().int().nonnegative(),
  lastSeenAt: z.string().optional(),
});

const contractSchema = z.object({
  id: z.string(),
  consumerName: z.string(),
  providerBackendId: z.string(),
  version: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  expectations: z.array(expectationSchema).max(2_000),
});

const deprecationSchema = z.object({
  id: z.string(),
  operationKey: z.string(),
  deprecatedAt: z.string(),
  sunsetAt: z.string(),
  reason: z.string(),
  replacement: z.string().optional(),
  declaredBy: z.string(),
});

type ConsumerContractsState = {
  contracts: ConsumerContract[];
  deprecations: Record<string, Deprecation[]>;
  saveContract: (contract: ConsumerContract) => void;
  removeContract: (id: string) => void;
  declareDeprecation: (backendId: string, deprecation: Deprecation) => void;
  withdrawDeprecation: (backendId: string, id: string) => void;
};

export const useConsumerContractsStore = create<ConsumerContractsState>()(
  persist(
    (set) => ({
      contracts: [],
      deprecations: {},

      saveContract: (contract) =>
        set((state) => ({
          // Keyed by id so re-recording a consumer replaces its contract rather
          // than accumulating stale expectations beside the current ones.
          contracts: [
            contract,
            ...state.contracts.filter((entry) => entry.id !== contract.id),
          ].slice(0, MAX_CONSUMERS),
        })),

      removeContract: (id) =>
        set((state) => ({ contracts: state.contracts.filter((entry) => entry.id !== id) })),

      declareDeprecation: (backendId, deprecation) =>
        set((state) => ({
          deprecations: {
            ...state.deprecations,
            [backendId]: [
              deprecation,
              ...(state.deprecations[backendId] ?? []).filter(
                (entry) => entry.operationKey !== deprecation.operationKey
              ),
            ].slice(0, MAX_DEPRECATIONS),
          },
        })),

      withdrawDeprecation: (backendId, id) =>
        set((state) => ({
          deprecations: {
            ...state.deprecations,
            [backendId]: (state.deprecations[backendId] ?? []).filter(
              (entry) => entry.id !== id
            ),
          },
        })),
    }),
    {
      name: "ct-consumer-contracts",
      storage: safeJSONStorage(),
      partialize: ({ contracts, deprecations }) => ({ contracts, deprecations }),
      merge: (persisted, current) => {
        const stored = persisted as
          | { contracts?: unknown; deprecations?: Record<string, unknown> }
          | undefined;
        const deprecations: Record<string, Deprecation[]> = {};
        for (const [backendId, value] of Object.entries(stored?.deprecations ?? {})) {
          deprecations[backendId] = z
            .array(deprecationSchema)
            .max(MAX_DEPRECATIONS)
            .catch([])
            .parse(value);
        }
        return {
          ...current,
          contracts: z
            .array(contractSchema)
            .max(MAX_CONSUMERS)
            .catch([])
            .parse(stored?.contracts),
          deprecations,
        };
      },
    }
  )
);

export function selectConsumerContracts(
  state: ConsumerContractsState,
  backendId: string
): ConsumerContract[] {
  return state.contracts.filter((entry) => entry.providerBackendId === backendId);
}
