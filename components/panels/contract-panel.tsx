"use client";

import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useContractFns } from "@/components/contract/hooks/use-contract-fns";
import { ReadSection } from "@/components/contract/read-section";
import { WriteSection } from "@/components/contract/write-section";
import type { SavedContract } from "@/components/dashboard/types";
import { CHAINS } from "@/lib/chains";

/**
 * The full Read/Write UI for one contract, rendered inside a floating panel.
 * State is contract-scoped, so the same hooks/components as the main page
 * work unchanged.
 */
export function ContractPanel({ contract }: { contract: SavedContract }) {
  const { reads, autoReads, writes } = useContractFns(contract.abi);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className="truncate font-mono text-[11px] text-muted-foreground">
          {contract.address}
        </span>
        <Badge variant="outline" className="shrink-0">
          {CHAINS[contract.chainId].label}
        </Badge>
      </div>
      <Tabs defaultValue="read">
        <TabsList className="w-full">
          <TabsTrigger value="read" className="flex-1">
            Read ({autoReads.length + reads.length})
          </TabsTrigger>
          <TabsTrigger value="write" className="flex-1">
            Write ({writes.length})
          </TabsTrigger>
        </TabsList>
        <TabsContent value="read" className="pt-3">
          <ReadSection contract={contract} autoReads={autoReads} reads={reads} />
        </TabsContent>
        <TabsContent value="write" className="pt-3">
          <WriteSection contract={contract} writes={writes} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
