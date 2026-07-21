"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { baseSepolia } from "wagmi/chains";
import { contractFormSchema } from "@/lib/schemas/contract";
import { useContractsStore } from "@/lib/stores/contracts-store";
import type { SupportedChainId } from "@/lib/chains";
import type { SavedContract } from "../types";
import { validateAbi } from "../utils/validate-abi";

type FieldErrors = Partial<
  Record<"name" | "address" | "chainId" | "abiText", string>
>;

/**
 * Backing form for the add/edit contract dialogs. Pass an existing contract to
 * edit it in place (update the store, no navigation); omit it to register a new
 * one (add + navigate to its page).
 */
export function useContractForm(onDone: () => void, initial?: SavedContract) {
  const router = useRouter();
  const addContract = useContractsStore((s) => s.addContract);
  const updateContract = useContractsStore((s) => s.updateContract);
  const isEdit = initial !== undefined;

  const [name, setName] = useState(initial?.name ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [chainId, setChainId] = useState<SupportedChainId>(
    initial?.chainId ?? baseSepolia.id
  );
  const [abiText, setAbiText] = useState(
    initial ? JSON.stringify(initial.abi, null, 2) : ""
  );
  const [errors, setErrors] = useState<FieldErrors>({});

  // Reset to the seed values — empty for add, the contract's own values for
  // edit — so reopening a dialog always shows a clean, correct starting state.
  function reset() {
    setName(initial?.name ?? "");
    setAddress(initial?.address ?? "");
    setChainId(initial?.chainId ?? baseSepolia.id);
    setAbiText(initial ? JSON.stringify(initial.abi, null, 2) : "");
    setErrors({});
  }

  function submit() {
    const parsed = contractFormSchema.safeParse({
      name,
      address,
      chainId,
      abiText,
    });
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof FieldErrors;
        if (!next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }

    const abi = validateAbi(parsed.data.abiText);
    if (!abi.ok) {
      setErrors({ abiText: abi.error });
      return;
    }

    const fields = {
      name: parsed.data.name,
      address: parsed.data.address as `0x${string}`,
      chainId: parsed.data.chainId as SupportedChainId,
      abi: abi.abi,
    };

    if (isEdit) {
      updateContract(initial.id, fields);
      toast.success(`${fields.name} updated.`);
      onDone();
      return;
    }

    const result = addContract(fields);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success(
      `${fields.name} added — ${abi.functionCount} functions detected.`
    );
    reset();
    onDone();
    router.push(`/contract/${result.id}`);
  }

  return {
    isEdit,
    name,
    setName,
    address,
    setAddress,
    chainId,
    setChainId,
    abiText,
    setAbiText,
    errors,
    submit,
    reset,
  };
}

export type ContractForm = ReturnType<typeof useContractForm>;
