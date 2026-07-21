"use client";

import { useState } from "react";
import {
  useAccount,
  useConnect,
  useConnections,
  useDisconnect,
  useSwitchAccount,
} from "wagmi";
import { Check, Plus, Power, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useSettingsStore } from "@/lib/stores/settings-store";
import { cn } from "@/lib/utils";

function truncateAddress(address?: string) {
  return address ? `${address.slice(0, 6)}…${address.slice(-4)}` : "";
}

/**
 * Multi-wallet manager: lists every connected wallet, switches the active
 * one, disconnects individually, and connects additional wallets discovered
 * via EIP-6963. Lets testers SIWE as one account while writing as another.
 */
export function WalletManager() {
  const [open, setOpen] = useState(false);
  const { address, connector: activeConnector, isConnected } = useAccount();
  const connections = useConnections();
  const { connectors, connect, isPending } = useConnect();
  const { switchAccount } = useSwitchAccount();
  const { disconnect } = useDisconnect();
  const multiWallet = useSettingsStore((s) => s.multiWallet);
  const setMultiWallet = useSettingsStore((s) => s.setMultiWallet);

  const connectedIds = new Set(connections.map((c) => c.connector.id));
  // EIP-6963 discovered wallets not yet connected (skip the generic injected
  // fallback when specific wallets were discovered).
  const discovered = connectors.filter((c) => c.id !== "injected");
  const available = (discovered.length > 0 ? discovered : connectors).filter(
    (c) => !connectedIds.has(c.id)
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant={isConnected ? "outline" : "default"}>
          <Wallet data-icon="inline-start" />
          {isConnected ? (
            <span className="font-mono text-xs">
              {truncateAddress(address)}
              {connections.length > 1 ? (
                <span className="text-muted-foreground">
                  {" "}
                  +{connections.length - 1}
                </span>
              ) : null}
            </span>
          ) : (
            "Connect Wallet"
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-4">
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <Label htmlFor="multi-wallet-toggle" className="text-sm">
                Multi-wallet mode
              </Label>
              <span className="text-xs text-muted-foreground">
                Sign in as admin, write as a test user.
              </span>
            </div>
            <Switch
              id="multi-wallet-toggle"
              checked={multiWallet}
              onCheckedChange={setMultiWallet}
            />
          </div>

          {connections.length > 0 ? (
            <>
              <Separator />
              <div className="flex flex-col gap-2">
                {connections.map((connection) => {
                  const isActive =
                    connection.connector.id === activeConnector?.id;
                  return (
                    <div
                      key={connection.connector.id}
                      className={cn(
                        "flex items-center gap-2 rounded-md border px-2 py-1.5",
                        isActive && "border-brass/50 bg-brass/5"
                      )}
                    >
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        onClick={() =>
                          switchAccount({ connector: connection.connector })
                        }
                      >
                        {isActive ? (
                          <Check className="size-3.5 shrink-0 text-brass" />
                        ) : (
                          <span className="size-3.5 shrink-0" />
                        )}
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-xs font-medium">
                            {connection.connector.name}
                          </span>
                          <span className="truncate font-mono text-[11px] text-muted-foreground">
                            {truncateAddress(connection.accounts[0])}
                          </span>
                        </span>
                        {isActive ? (
                          <Badge
                            variant="outline"
                            className="ml-auto shrink-0 text-[10px]"
                          >
                            active
                          </Badge>
                        ) : null}
                      </button>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Disconnect ${connection.connector.name}`}
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() =>
                          disconnect({ connector: connection.connector })
                        }
                      >
                        <Power />
                      </Button>
                    </div>
                  );
                })}
              </div>
            </>
          ) : null}

          {connections.length === 0 || multiWallet ? (
            <>
              <Separator />
              <div className="flex flex-col gap-2">
                <span className="text-xs text-muted-foreground">
                  {connections.length === 0
                    ? "Connect a browser wallet:"
                    : "Connect another wallet:"}
                </span>
                {available.length === 0 ? (
                  <span className="text-xs text-muted-foreground">
                    No other browser wallets detected. Each wallet extension
                    (MetaMask, Rabby…) appears once — to run two side by side,
                    connect two different wallet apps. Two accounts inside one
                    wallet are switched from within that wallet.
                  </span>
                ) : (
                  available.map((connector) => (
                    <Button
                      key={connector.id}
                      variant="outline"
                      size="sm"
                      className="justify-start"
                      disabled={isPending}
                      onClick={() => connect({ connector })}
                    >
                      {isPending ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <Plus data-icon="inline-start" />
                      )}
                      {connector.name}
                    </Button>
                  ))
                )}
              </div>
            </>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
