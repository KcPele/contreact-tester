import { bsc, baseSepolia } from "wagmi/chains";
import type { Chain } from "viem";

export const SUPPORTED_CHAIN_IDS = [bsc.id, baseSepolia.id] as const;

export type SupportedChainId = (typeof SUPPORTED_CHAIN_IDS)[number];

type ChainMeta = {
  chain: Chain;
  label: string;
  explorerTxUrl: (hash: string) => string;
  explorerAddressUrl: (address: string) => string;
};

export const CHAINS: Record<SupportedChainId, ChainMeta> = {
  [bsc.id]: {
    chain: bsc,
    label: "BNB Smart Chain",
    explorerTxUrl: (hash) => `https://bscscan.com/tx/${hash}`,
    explorerAddressUrl: (address) => `https://bscscan.com/address/${address}`,
  },
  [baseSepolia.id]: {
    chain: baseSepolia,
    label: "Base Sepolia",
    explorerTxUrl: (hash) => `https://sepolia.basescan.org/tx/${hash}`,
    explorerAddressUrl: (address) =>
      `https://sepolia.basescan.org/address/${address}`,
  },
};

export function isSupportedChainId(id: number): id is SupportedChainId {
  return SUPPORTED_CHAIN_IDS.includes(id as SupportedChainId);
}
