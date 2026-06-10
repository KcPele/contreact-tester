import type { Abi } from "viem";
import type { SupportedChainId } from "@/lib/chains";

export type SavedContract = {
  id: string;
  name: string;
  address: `0x${string}`;
  chainId: SupportedChainId;
  abi: Abi;
  createdAt: number;
};

export const MAX_CONTRACTS = 4;
