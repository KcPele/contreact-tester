"use client";

import { useEffect } from "react";
import { useAccount, useConfig } from "wagmi";
import { readContract, readContracts } from "wagmi/actions";
import { useQuery } from "@tanstack/react-query";
import type { Abi } from "viem";
import type { SupportedChainId } from "@/lib/chains";
import {
  resultKey,
  useContractResultsStore,
} from "@/lib/stores/contract-results-store";
import { useReadAsStore } from "@/lib/stores/read-as-store";
import { applySource } from "@/lib/bindings/sources";
import type { FunctionMeta } from "../types";

type ReadEntry =
  | { status: "success"; result: unknown }
  | { status: "failure"; error: Error };

export function useAutoReads(
  contractId: string,
  address: `0x${string}`,
  abi: Abi,
  chainId: SupportedChainId,
  autoReads: FunctionMeta[]
) {
  const config = useConfig();
  const setResult = useContractResultsStore((s) => s.setResult);
  const writeConfirmedAt = useContractResultsStore(
    (s) => s.writeConfirmedAt[contractId]
  );

  const { address: connected } = useAccount();
  const callAsWallet = useReadAsStore((s) => s.callAsWallet);
  // Calling as the wallet requires individual eth_calls: a multicall would run
  // each getter with the Multicall3 contract as msg.sender, not the user.
  const asWallet = callAsWallet && !!connected;

  const {
    data,
    isLoading,
    refetch,
    isRefetching,
  } = useQuery<ReadEntry[]>({
    // `connected` in the key so connecting/toggling refetches with the new from.
    queryKey: [
      "auto-reads",
      contractId,
      chainId,
      asWallet ? connected : null,
      autoReads.map((m) => m.signature),
    ],
    enabled: autoReads.length > 0,
    queryFn: async () => {
      if (asWallet) {
        return Promise.all(
          autoReads.map((meta) =>
            readContract(config, {
              address,
              abi,
              functionName: meta.fn.name,
              chainId,
              account: connected,
            })
              .then((result) => ({ status: "success" as const, result }))
              .catch((error) => ({ status: "failure" as const, error }))
          )
        );
      }
      // Anonymous view — Multicall3 batches all getters into one fast call.
      const results = await readContracts(config, {
        allowFailure: true,
        contracts: autoReads.map((meta) => ({
          address,
          abi,
          functionName: meta.fn.name,
          chainId,
        })),
      });
      return results.map((r) =>
        r.status === "success"
          ? { status: "success" as const, result: r.result }
          : { status: "failure" as const, error: r.error as Error }
      );
    },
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
    results: autoReads.map((meta, i) => {
      const entry = data?.[i];
      return {
        meta,
        result: entry?.status === "success" ? entry.result : undefined,
        error: entry?.status === "failure" ? entry.error : undefined,
        resultKey: resultKey(contractId, meta.signature),
      };
    }),
    isLoading,
    isRefetching,
    refetch,
  };
}
