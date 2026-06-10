import { createConfig, http } from "wagmi";
import { bsc, baseSepolia } from "wagmi/chains";
import { getDefaultConfig } from "connectkit";

export const wagmiConfig = createConfig(
  getDefaultConfig({
    appName: "Contract Tester",
    appDescription:
      "Test backend-generated signatures against smart contracts.",
    chains: [bsc, baseSepolia],
    transports: {
      [bsc.id]: http(),
      [baseSepolia.id]: http(),
    },
    walletConnectProjectId:
      process.env.NEXT_PUBLIC_WC_PROJECT_ID ?? "",
    ssr: true,
  })
);
