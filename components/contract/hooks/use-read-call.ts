"use client";

import { useMutation } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import { readContract } from "wagmi/actions";
import type { Abi } from "viem";
import type { SupportedChainId } from "@/lib/chains";
import type { FunctionMeta } from "../types";
import { formatCallError } from "../utils/format-result";

export function useReadCall(
  address: `0x${string}`,
  abi: Abi,
  chainId: SupportedChainId,
  meta: FunctionMeta
) {
  const config = useConfig();

  const mutation = useMutation({
    mutationFn: async (args: unknown[]) =>
      readContract(config, {
        address,
        abi,
        functionName: meta.fn.name,
        args,
        chainId,
      }),
  });

  return {
    query: mutation.mutate,
    result: mutation.data,
    error: mutation.error ? formatCallError(mutation.error) : null,
    isLoading: mutation.isPending,
  };
}
