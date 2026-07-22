"use client";

import { useMutation } from "@tanstack/react-query";
import { useAccount, useConfig } from "wagmi";
import { getPublicClient } from "wagmi/actions";
import { formatEther, formatGwei, type Abi } from "viem";
import { CHAINS, type SupportedChainId } from "@/lib/chains";
import type { FunctionMeta } from "../types";
import { formatCallError } from "../utils/format-result";

export type GasEstimate = {
  gas: bigint;
  gasPriceGwei: string;
  cost: string;
  symbol: string;
};

export function useGasEstimate(
  address: `0x${string}`,
  abi: Abi,
  chainId: SupportedChainId,
  meta: FunctionMeta
) {
  const config = useConfig();
  const { address: account } = useAccount();
  // Without a connected wallet, estimate as a non-zero dummy sender — many
  // contracts (e.g. ERC-20) reject calls from the zero address.
  const sender =
    account ?? "0x000000000000000000000000000000000000dEaD";

  const mutation = useMutation({
    mutationFn: async ({
      args,
      value,
    }: {
      args: unknown[];
      value: bigint;
    }): Promise<GasEstimate> => {
      const client = getPublicClient(config, { chainId });
      if (!client) throw new Error("No RPC client for this chain.");
      const [gas, gasPrice] = await Promise.all([
        client.estimateContractGas({
          address,
          abi,
          functionName: meta.fn.name,
          args,
          account: sender,
          ...(meta.payable && value > 0n ? { value } : {}),
        }),
        client.getGasPrice(),
      ]);
      return {
        gas,
        gasPriceGwei: formatGwei(gasPrice),
        cost: formatEther(gas * gasPrice),
        symbol: CHAINS[chainId].chain.nativeCurrency.symbol,
      };
    },
  });

  return {
    estimate: mutation.mutate,
    result: mutation.data,
    error: mutation.error ? formatCallError(mutation.error) : null,
    isLoading: mutation.isPending,
  };
}
