"use client";

import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { aiRequestErrorFrom } from "@/lib/ai/client-error";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { useContractTestsStore } from "@/lib/stores/contract-tests-store";
import type { AiContractDraftGeneration } from "@/lib/testing/ai/contract-draft-types";

export const CONTRACT_DRAFT_GOALS = [
  "happy-path",
  "negative",
  "boundary",
  "revert",
] as const;

export type ContractDraftGoal = (typeof CONTRACT_DRAFT_GOALS)[number];

/**
 * Contract drafts, reviewed before they join the suite.
 *
 * Approved drafts are saved **disabled**, exactly like HTTP drafts. A generated
 * case that runs the moment it appears has skipped the only step that makes
 * generation safe.
 */
export function useAiContractDrafts() {
  const contracts = useContractsStore((state) => state.contracts);
  const addTestCase = useContractTestsStore((state) => state.addTestCase);
  const [contractId, setContractId] = useState("");
  const [goals, setGoals] = useState<ContractDraftGoal[]>([...CONTRACT_DRAFT_GOALS]);

  const contract = useMemo(
    () => contracts.find((entry) => entry.id === contractId) ?? contracts[0],
    [contractId, contracts]
  );

  const mutation = useMutation({
    mutationFn: async (): Promise<AiContractDraftGeneration> => {
      if (!contract) throw new Error("Add a contract before generating drafts.");
      const response = await fetch("/api/ai/generate-contract-tests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contractId: contract.id,
          contractName: contract.name,
          chainId: contract.chainId,
          abi: contract.abi,
          goals,
        }),
      });
      const value: unknown = await response.json();
      if (!response.ok) {
        throw aiRequestErrorFrom(value, "AI contract draft generation failed.");
      }
      return (value as { data: AiContractDraftGeneration }).data;
    },
  });

  function toggleGoal(goal: ContractDraftGoal) {
    setGoals((current) =>
      current.includes(goal)
        ? current.length === 1
          ? current
          : current.filter((item) => item !== goal)
        : [...current, goal]
    );
  }

  function approve(draftIds: ReadonlySet<string>) {
    if (!mutation.data) return;
    const selected = mutation.data.drafts.filter((draft) => draftIds.has(draft.draftId));
    if (selected.length === 0) return;
    for (const draft of selected) {
      // The store mints its own id and timestamps; the draft's are a plan.
      addTestCase({
        contractId: draft.testCase.contractId,
        name: draft.testCase.name,
        ...(draft.testCase.description ? { description: draft.testCase.description } : {}),
        enabled: false,
        functionSignature: draft.testCase.functionSignature,
        inputs: draft.testCase.inputs,
        arrayCounts: draft.testCase.arrayCounts,
        mode: draft.testCase.mode,
        caller: draft.testCase.caller,
        blockTag: draft.testCase.blockTag,
        assertions: draft.testCase.assertions,
        source: draft.testCase.source,
      });
    }
    toast.success(
      `${selected.length} contract draft${selected.length === 1 ? "" : "s"} saved disabled for review.`
    );
  }

  return {
    contracts,
    contract,
    contractId: contract?.id ?? "",
    setContractId,
    goals,
    toggleGoal,
    generate: () => mutation.mutate(),
    approve,
    generation: mutation.data,
    isPending: mutation.isPending,
    error: mutation.error,
  };
}
