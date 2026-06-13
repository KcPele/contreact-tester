"use client";

import { useMemo, useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConnectKitProvider } from "connectkit";
import { Toaster } from "@/components/ui/sonner";
import { AuthHydrator } from "@/components/auth/auth-hydrator";
import { MigrateDialog } from "@/components/auth/migrate-dialog";
import { PresenceReporter } from "@/components/live/presence-reporter";
import { SessionExitDialog } from "@/components/live/session-exit-dialog";
import { useSSE } from "@/components/hooks/use-sse";
import { useSettingsStore } from "@/lib/stores/settings-store";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { makeWagmiConfig, wagmiConfig } from "./wagmi-config";

function SSEConnector() {
  useSSE();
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
  const hydrated = useHydrated();
  const rpcUrls = useSettingsStore((s) => s.rpcUrls);

  // Custom RPCs come from persisted settings — only swap the config in
  // after hydration so SSR markup matches.
  const config = useMemo(
    () => (hydrated ? makeWagmiConfig(rpcUrls) : wagmiConfig),
    [hydrated, rpcUrls]
  );

  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <ConnectKitProvider theme="soft">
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
  );
}
