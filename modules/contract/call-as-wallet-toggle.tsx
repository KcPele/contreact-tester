"use client";

import { useAccount } from "wagmi";
import { UserRoundCheck } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useReadAsStore } from "@/lib/stores/read-as-store";

function shortAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/**
 * Toggles whether reads are sent with the connected wallet as `from` so
 * `msg.sender`-dependent getters reflect the user. Disabled until a wallet is
 * connected (there's no address to call as).
 */
export function CallAsWalletToggle() {
  const { address } = useAccount();
  const callAsWallet = useReadAsStore((s) => s.callAsWallet);
  const setCallAsWallet = useReadAsStore((s) => s.setCallAsWallet);

  const active = callAsWallet && !!address;

  return (
    <TooltipProvider>
    <Tooltip>
      <TooltipTrigger asChild>
        <label
          className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-xs"
          data-active={active ? "" : undefined}
        >
          <UserRoundCheck
            className={active ? "size-3.5 text-brass" : "size-3.5 text-muted-foreground"}
          />
          <span className="text-muted-foreground">
            {active && address ? `Reading as ${shortAddress(address)}` : "Read as wallet"}
          </span>
          <Switch
            checked={callAsWallet}
            disabled={!address}
            onCheckedChange={setCallAsWallet}
            aria-label="Call reads as the connected wallet"
          />
        </label>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        {address
          ? "Sends your connected wallet as msg.sender on read calls, so view functions return data specific to your address. When off, reads are made as the zero address."
          : "Connect a wallet to send it as msg.sender on read calls."}
      </TooltipContent>
    </Tooltip>
    </TooltipProvider>
  );
}
