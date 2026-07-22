"use client";

import { AppWindow, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { usePanelsStore } from "@/lib/stores/panels-store";
import { CHAINS } from "@/lib/chains";

/**
 * Open another registered contract in a floating panel — e.g. read the
 * Vault's nonce while working the Manager contract.
 */
export function OpenContractMenu({
  currentContractId,
}: {
  currentContractId: string;
}) {
  const allContracts = useContractsStore((s) => s.contracts);
  const openPanel = usePanelsStore((s) => s.openPanel);
  const contracts = allContracts.filter((c) => c.id !== currentContractId);

  if (contracts.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          <AppWindow data-icon="inline-start" />
          Open contract
          <ChevronDown data-icon="inline-end" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>Open in a floating panel</DropdownMenuLabel>
        <DropdownMenuGroup>
          {contracts.map((contract) => (
            <DropdownMenuItem
              key={contract.id}
              onSelect={() =>
                openPanel(`contract:${contract.id}`, {
                  kind: "contract",
                  contractId: contract.id,
                })
              }
            >
              <span className="flex-1 truncate">{contract.name}</span>
              <Badge variant="outline" className="ml-2 text-[10px]">
                {CHAINS[contract.chainId].label}
              </Badge>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
