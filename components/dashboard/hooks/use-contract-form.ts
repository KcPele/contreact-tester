"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { baseSepolia } from "wagmi/chains";
import { contractFormSchema } from "@/lib/schemas/contract";
import { useContractsStore } from "@/lib/stores/contracts-store";
import type { SupportedChainId } from "@/lib/chains";
import { validateAbi } from "../utils/validate-abi";

type FieldErrors = Partial<
  Record<"name" | "address" | "chainId" | "abiText", string>
>;

export function useContractForm(onDone: () => void) {
  const router = useRouter();
  const addContract = useContractsStore((s) => s.addContract);

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [chainId, setChainId] = useState<SupportedChainId>(baseSepolia.id);
  const [abiText, setAbiText] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});

  function reset() {
    setName("");
    setAddress("");
    setChainId(baseSepolia.id);
    setAbiText("");
    setErrors({});
  }

  function generate() {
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

    const result = addContract({
      name: parsed.data.name,
      address: parsed.data.address as `0x${string}`,
      chainId: parsed.data.chainId as SupportedChainId,
      abi: abi.abi,
    });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success(
      `${parsed.data.name} added — ${abi.functionCount} functions detected.`
    );
    reset();
    onDone();
    router.push(`/contract/${result.id}`);
  }

  return {
    name,
    setName,
    address,
    setAddress,
    chainId,
    setChainId,
    abiText,
    setAbiText,
    errors,
    generate,
    reset,
  };
}
