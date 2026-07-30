"use client";

import { useCallback, useMemo } from "react";
import { toFunctionSignature, type Abi, type AbiFunction } from "viem";
import { useContractTestsStore } from "@/lib/stores/contract-tests-store";
import type { ContractInvariant } from "@/lib/testing/contract-types";
import type { SavedContract } from "@/modules/dashboard/types";

/** Suite that holds a contract's invariants — created on first use. */
const DEFAULT_SUITE_NAME = "Invariants";

/**
 * Invariants live on a suite because they are sequence-scoped: they describe a
 * property that must hold across the whole ordered run, not a single call.
 * Contracts get one implicit suite so a user never has to create one first.
 */
export function useContractInvariants(contract: SavedContract) {
  const suites = useContractTestsStore((state) => state.suites);
  const addSuite = useContractTestsStore((state) => state.addSuite);
  const addInvariant = useContractTestsStore((state) => state.addInvariant);
  const removeInvariant = useContractTestsStore((state) => state.removeInvariant);
  const toggleInvariant = useContractTestsStore((state) => state.toggleInvariant);

  const suite = useMemo(
    () => suites.find((entry) => entry.contractId === contract.id),
    [suites, contract.id]
  );

  const invariants = useMemo<ContractInvariant[]>(
    () => suite?.invariants ?? [],
    [suite]
  );

  /** Zero-input view functions — the only ones usable as a probe without args. */
  const probeCandidates = useMemo(() => {
    const abi = contract.abi as Abi;
    return abi
      .filter(
        (item): item is AbiFunction =>
          item.type === "function" &&
          (item.stateMutability === "view" || item.stateMutability === "pure") &&
          item.inputs.length === 0 &&
          item.outputs.length > 0
      )
      .map((item) => ({ signature: toFunctionSignature(item), name: item.name }));
  }, [contract.abi]);

  const add = useCallback(
    (invariant: Omit<ContractInvariant, "id">) => {
      const target = suite?.id
        ?? (() => {
          const created = addSuite({
            contractId: contract.id,
            name: DEFAULT_SUITE_NAME,
            testCaseIds: [],
            stopOnFailure: false,
          });
          return created.ok ? created.id : undefined;
        })();
      if (!target) return { ok: false as const, error: "Could not create the invariant suite" };
      return addInvariant(target, invariant);
    },
    [suite?.id, addSuite, addInvariant, contract.id]
  );

  return {
    invariants,
    probeCandidates,
    add,
    remove: (id: string) => suite && removeInvariant(suite.id, id),
    toggle: (id: string) => suite && toggleInvariant(suite.id, id),
  };
}
