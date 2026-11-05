"use client";

import { useEffect, useState, type ReactNode } from "react";
import { WagmiProvider, type Config } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConnectKitProvider } from "connectkit";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { AuthHydrator } from "@/modules/auth/auth-hydrator";
import { MigrateDialog } from "@/modules/auth/migrate-dialog";
import { PresenceReporter } from "@/components/live/presence-reporter";
import { SessionExitDialog } from "@/components/live/session-exit-dialog";
import { useSSE } from "@/components/hooks/use-sse";
import { useSettingsStore } from "@/lib/stores/settings-store";
import { makeWagmiConfig, wagmiConfig } from "./wagmi-config";

function SSEConnector() {
  useSSE();
  return null;
}

/**
 * Re-announce EIP-6963 wallets after mount. wagmi drops providers that
 * announce before its storage has hydrated (a real check inside its mipd
 * subscription), which with `ssr: true` is exactly when MetaMask/Rabby fire.
 * Re-dispatching the request once we're mounted and hydrated makes every
 * installed wallet re-announce, so all of them become connectable — not just
 * the generic injected fallback.
 */
function WalletDiscoveryBootstrap() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const request = () =>
      window.dispatchEvent(new Event("eip6963:requestProvider"));
    // setTimeout so these run after wagmi's synchronous rehydrate effect.
    const t0 = setTimeout(request, 0);
    const t1 = setTimeout(request, 400);
    return () => {
      clearTimeout(t0);
      clearTimeout(t1);
    };
  }, []);
  return null;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: false },
        },
      })
  );

  // ONE stable config for the whole client session. Recreating it (as we did
  // on hydration / rpcUrl change) resets wagmi's connector store and drops
  // EIP-6963-discovered wallets, leaving only the generic injected connector.
  // Custom RPCs are read once here; changing them applies on reload.
  const [config] = useState<Config>(() =>
    typeof window === "undefined"
      ? wagmiConfig
      : makeWagmiConfig(useSettingsStore.getState().rpcUrls)
  );

  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <ConnectKitProvider theme="soft">
          <WalletDiscoveryBootstrap />
          <AuthHydrator />
          <SSEConnector />
          <PresenceReporter />
          <SessionExitDialog />
          <MigrateDialog />
          {children}
          <Toaster position="bottom-right" />
        </ConnectKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
    </ThemeProvider>
  );
}
