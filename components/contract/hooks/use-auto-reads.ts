"use client";

import { useReadContracts } from "wagmi";
import type { Abi } from "viem";
import type { SupportedChainId } from "@/lib/chains";
import type { FunctionMeta } from "../types";

export function useAutoReads(
  address: `0x${string}`,
  abi: Abi,
  chainId: SupportedChainId,
  autoReads: FunctionMeta[]
) {
  const { data, isLoading, refetch, isRefetching } = useReadContracts({
    contracts: autoReads.map((meta) => ({
      address,
      abi,
      functionName: meta.fn.name,
      chainId,
    })),
    query: { enabled: autoReads.length > 0 },
  });

  return {
    results: autoReads.map((meta, i) => ({
      meta,
      result: data?.[i]?.result,
      error: data?.[i]?.error,
    })),
    isLoading,
    isRefetching,
    refetch,
  };
}
