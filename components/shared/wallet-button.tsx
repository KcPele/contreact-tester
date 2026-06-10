"use client";

import { ConnectKitButton } from "connectkit";
import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";

function truncateAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function WalletButton() {
  return (
    <ConnectKitButton.Custom>
      {({ isConnected, isConnecting, show, address, chain }) => (
        <Button
          variant={isConnected ? "outline" : "default"}
          onClick={show}
          disabled={isConnecting}
        >
          <Wallet data-icon="inline-start" />
          {isConnected && address ? (
            <span className="font-mono text-xs">
              {truncateAddress(address)}
              {chain ? (
                <span className="text-muted-foreground"> · {chain.name}</span>
              ) : null}
            </span>
          ) : (
            "Connect Wallet"
          )}
        </Button>
      )}
    </ConnectKitButton.Custom>
  );
}
