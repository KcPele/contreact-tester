"use client";

import { useMutation } from "@tanstack/react-query";
import { useAccount, useConfig } from "wagmi";
import { readContract } from "wagmi/actions";
import type { Abi } from "viem";
import type { SupportedChainId } from "@/lib/chains";
import {
  resultKey,
  useContractResultsStore,
} from "@/lib/stores/contract-results-store";
import { useReadAsStore } from "@/lib/stores/read-as-store";
import { applySource } from "@/lib/bindings/sources";
import { logActivity } from "@/lib/stores/activity-store";
import type { FunctionMeta } from "../types";
import { formatCallError, stringifyResult } from "../utils/format-result";

export function useReadCall(
  contractId: string,
  address: `0x${string}`,
  abi: Abi,
  chainId: SupportedChainId,
  meta: FunctionMeta
) {
  const config = useConfig();
  const key = resultKey(contractId, meta.signature);
  const stored = useContractResultsStore((s) => s.results[key]);
  const setResult = useContractResultsStore((s) => s.setResult);
  // Send the connected wallet as `from` so msg.sender-dependent getters
  // reflect the user (Etherscan-style); undefined keeps the anonymous view.
  const { address: connected } = useAccount();
  const callAsWallet = useReadAsStore((s) => s.callAsWallet);
  const account = callAsWallet ? connected : undefined;

  const mutation = useMutation({
    mutationFn: async (args: unknown[]) => {
      const started = performance.now();
      try {
        const data = await readContract(config, {
          address,
          abi,
          functionName: meta.fn.name,
          args,
          chainId,
          account,
        });
        logActivity({
          kind: "read",
          label: meta.signature,
          detail: { args: stringifyResult(args, false), result: data },
          ok: true,
          durationMs: Math.round(performance.now() - started),
        });
        return data;
      } catch (error) {
        logActivity({
          kind: "read",
          label: meta.signature,
          detail: formatCallError(error),
          ok: false,
          durationMs: Math.round(performance.now() - started),
        });
        throw error;
      }
    },
    onSuccess: (data) => {
      setResult(key, data);
      applySource("contract", key);
    },
  });

  return {
    query: mutation.mutate,
    /** Latest result — survives accordion close (seeded from the store). */
    result: mutation.data ?? stored?.data,
    error: mutation.error ? formatCallError(mutation.error) : null,
    isLoading: mutation.isPending,
    resultKey: key,
  };
}
