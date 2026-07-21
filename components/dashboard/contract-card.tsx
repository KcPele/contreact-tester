"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, FileCode2, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EditContractDialog } from "./edit-contract-dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CopyButton } from "@/components/shared/copy-button";
import { CHAINS } from "@/lib/chains";
import type { SavedContract } from "./types";

function truncateAddress(address: string) {
  return `${address.slice(0, 10)}…${address.slice(-8)}`;
}

export function ContractCard({
  contract,
  onRemove,
}: {
  contract: SavedContract;
  onRemove: (id: string) => void;
}) {
  const [editOpen, setEditOpen] = useState(false);
  const functionCount = contract.abi.filter(
    (item) => item.type === "function"
  ).length;

  return (
    <Card className="group transition-shadow duration-300 hover:shadow-md">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="font-heading text-xl">
            {contract.name}
          </CardTitle>
          <Badge variant="outline">{CHAINS[contract.chainId].label}</Badge>
        </div>
        <CardDescription className="flex items-center gap-1">
          <span className="font-mono text-xs">
            {truncateAddress(contract.address)}
          </span>
          <CopyButton value={contract.address} />
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <FileCode2 className="size-4 text-brass" />
          {functionCount} functions
        </div>
      </CardContent>
      <CardFooter className="justify-between">
        <Button asChild variant="secondary">
          <Link href={`/contract/${contract.id}`}>
            Interact
            <ArrowUpRight data-icon="inline-end" />
          </Link>
        </Button>
        <div className="flex items-center gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Edit ${contract.name}`}
            className="text-muted-foreground hover:text-foreground"
            onClick={() => setEditOpen(true)}
          >
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Remove ${contract.name}`}
            className="text-muted-foreground hover:text-destructive"
            onClick={() => onRemove(contract.id)}
          >
            <Trash2 />
          </Button>
        </div>
      </CardFooter>

      <EditContractDialog
        contract={contract}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
    </Card>
  );
}
