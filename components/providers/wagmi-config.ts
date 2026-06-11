import { createConfig, http, type Config } from "wagmi";
import { bsc, baseSepolia } from "wagmi/chains";
import { injected } from "wagmi/connectors";
import type { SupportedChainId } from "@/lib/chains";

/**
 * Injected wallets only (MetaMask, Rabby, …) — no WalletConnect, it caused
 * socket errors and the team doesn't use it. EIP-6963 discovery picks up
 * every installed browser wallet automatically, which also enables
 * connecting several wallets side by side.
 */
export function makeWagmiConfig(
  rpcUrls: Partial<Record<SupportedChainId, string>> = {}
): Config {
  return createConfig({
    chains: [bsc, baseSepolia],
    connectors: [injected({ shimDisconnect: true })],
    multiInjectedProviderDiscovery: true,
    ssr: true,
    transports: {
      [bsc.id]: http(rpcUrls[bsc.id] || undefined),
      [baseSepolia.id]: http(rpcUrls[baseSepolia.id] || undefined),
    },
  });
}

export const wagmiConfig = makeWagmiConfig();
