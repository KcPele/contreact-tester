import { createConfig, http } from "wagmi";
import { bsc, baseSepolia } from "wagmi/chains";
import { injected } from "wagmi/connectors";

/**
 * Injected wallets only (MetaMask, Rabby, …) — no WalletConnect, it caused
 * socket errors and the team doesn't use it. EIP-6963 discovery picks up
 * every installed browser wallet automatically, which also enables
 * connecting several wallets side by side.
 */
export const wagmiConfig = createConfig({
  chains: [bsc, baseSepolia],
  connectors: [injected({ shimDisconnect: true })],
  multiInjectedProviderDiscovery: true,
  ssr: true,
  transports: {
    [bsc.id]: http(),
    [baseSepolia.id]: http(),
  },
});
