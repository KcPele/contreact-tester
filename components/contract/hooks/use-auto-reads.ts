"use client";

import { useEffect } from "react";
import { useReadContracts } from "wagmi";
import type { Abi } from "viem";
import type { SupportedChainId } from "@/lib/chains";
import {
  resultKey,
  useContractResultsStore,
} from "@/lib/stores/contract-results-store";
import { applySource } from "@/lib/bindings/sources";
import type { FunctionMeta } from "../types";

export function useAutoReads(
  contractId: string,
  address: `0x${string}`,
  abi: Abi,
  chainId: SupportedChainId,
  autoReads: FunctionMeta[]
) {
  const setResult = useContractResultsStore((s) => s.setResult);
  const writeConfirmedAt = useContractResultsStore(
    (s) => s.writeConfirmedAt[contractId]
  );

  const { data, isLoading, refetch, isRefetching } = useReadContracts({
    contracts: autoReads.map((meta) => ({
      address,
      abi,
      functionName: meta.fn.name,
      chainId,
    })),
    query: { enabled: autoReads.length > 0 },
  });

  // Feed fresh values into the results store so they're draggable + bindable.
  useEffect(() => {
    if (!data) return;
    autoReads.forEach((meta, i) => {
      const entry = data[i];
      if (entry?.status === "success") {
        const key = resultKey(contractId, meta.signature);
        setResult(key, entry.result);
        applySource("contract", key);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, contractId, setResult]);

  // A confirmed write on this contract likely changed its state — refetch.
  useEffect(() => {
    if (writeConfirmedAt) refetch();
  }, [writeConfirmedAt, refetch]);

  return {
    results: autoReads.map((meta, i) => ({
      meta,
      result: data?.[i]?.result,
      error: data?.[i]?.error,
      resultKey: resultKey(contractId, meta.signature),
    })),
    isLoading,
    isRefetching,
    refetch,
  };
}
