import {
  arbitrum,
  arbitrumSepolia,
  base,
  baseSepolia,
  bsc,
  bscTestnet,
  mainnet,
  optimism,
  optimismSepolia,
  polygon,
  sepolia,
} from "wagmi/chains";
import type { Chain } from "viem";

/**
 * Chains this workbench can target.
 *
 * Each entry needs an explorer, so a transaction hash in a report is a link
 * somebody can follow rather than a hex string they have to paste somewhere.
 * That is the whole cost of adding one — the read, write, and simulate paths
 * are chain-agnostic and go through viem.
 *
 * `mainnet` is marked as such deliberately. A write on a mainnet chain costs
 * real money and cannot be undone, and the UI reads this flag rather than
 * maintaining its own list that would eventually disagree.
 */

export const SUPPORTED_CHAIN_IDS = [
  mainnet.id,
  sepolia.id,
  bsc.id,
  bscTestnet.id,
  base.id,
  baseSepolia.id,
  arbitrum.id,
  arbitrumSepolia.id,
  optimism.id,
  optimismSepolia.id,
  polygon.id,
] as const;

export type SupportedChainId = (typeof SUPPORTED_CHAIN_IDS)[number];

type ChainMeta = {
  chain: Chain;
  label: string;
  /** True when a write here spends real value. */
  isMainnet: boolean;
  explorerTxUrl: (hash: string) => string;
  explorerAddressUrl: (address: string) => string;
};

function explorer(base: string) {
  const root = base.replace(/\/$/, "");
  return {
    explorerTxUrl: (hash: string) => `${root}/tx/${hash}`,
    explorerAddressUrl: (address: string) => `${root}/address/${address}`,
  };
}

export const CHAINS: Record<SupportedChainId, ChainMeta> = {
  [mainnet.id]: {
    chain: mainnet,
    label: "Ethereum",
    isMainnet: true,
    ...explorer("https://etherscan.io"),
  },
  [sepolia.id]: {
    chain: sepolia,
    label: "Ethereum Sepolia",
    isMainnet: false,
    ...explorer("https://sepolia.etherscan.io"),
  },
  [bsc.id]: {
    chain: bsc,
    label: "BNB Smart Chain",
    isMainnet: true,
    ...explorer("https://bscscan.com"),
  },
  [bscTestnet.id]: {
    chain: bscTestnet,
    label: "BNB Smart Chain Testnet",
    isMainnet: false,
    ...explorer("https://testnet.bscscan.com"),
  },
  [base.id]: {
    chain: base,
    label: "Base",
    isMainnet: true,
    ...explorer("https://basescan.org"),
  },
  [baseSepolia.id]: {
    chain: baseSepolia,
    label: "Base Sepolia",
    isMainnet: false,
    ...explorer("https://sepolia.basescan.org"),
  },
  [arbitrum.id]: {
    chain: arbitrum,
    label: "Arbitrum One",
    isMainnet: true,
    ...explorer("https://arbiscan.io"),
  },
  [arbitrumSepolia.id]: {
    chain: arbitrumSepolia,
    label: "Arbitrum Sepolia",
    isMainnet: false,
    ...explorer("https://sepolia.arbiscan.io"),
  },
  [optimism.id]: {
    chain: optimism,
    label: "OP Mainnet",
    isMainnet: true,
    ...explorer("https://optimistic.etherscan.io"),
  },
  [optimismSepolia.id]: {
    chain: optimismSepolia,
    label: "OP Sepolia",
    isMainnet: false,
    ...explorer("https://sepolia-optimism.etherscan.io"),
  },
  [polygon.id]: {
    chain: polygon,
    label: "Polygon",
    isMainnet: true,
    ...explorer("https://polygonscan.com"),
  },
};

export function isSupportedChainId(id: number): id is SupportedChainId {
  return SUPPORTED_CHAIN_IDS.includes(id as SupportedChainId);
}

/** Used by the write path to decide whether an extra confirmation is needed. */
export function isMainnetChain(id: number): boolean {
  // An unknown chain is treated as mainnet: assuming a chain nobody classified
  // is a testnet is how a real transaction gets sent by accident.
  return isSupportedChainId(id) ? CHAINS[id].isMainnet : true;
}
