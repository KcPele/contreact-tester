"use client";

import { Inbox } from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { AddContractDialog } from "./add-contract-dialog";
import { ContractCard } from "./contract-card";
import { MAX_CONTRACTS } from "./types";

export function DashboardView() {
  const hydrated = useHydrated();
  const contracts = useContractsStore((s) => s.contracts);
  const removeContract = useContractsStore((s) => s.removeContract);

  return (
    <div className="mx-auto max-w-screen-2xl px-8 py-12">
      <div className="flex items-end justify-between gap-6 border-b pb-8">
        <div className="flex flex-col gap-3">
          <p className="text-xs font-medium tracking-[0.25em] text-brass uppercase">
            Signature testing workbench
          </p>
          <h1 className="font-heading text-5xl font-semibold">
            Contract Registry
          </h1>
          <p className="max-w-xl text-muted-foreground">
            Register a contract with its ABI and we generate an Etherscan-style
            interaction page — wire backend signatures straight into write
            calls.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <AddContractDialog
            disabled={hydrated && contracts.length >= MAX_CONTRACTS}
          />
          <span className="text-xs text-muted-foreground">
            {hydrated ? contracts.length : 0} of {MAX_CONTRACTS} contracts
          </span>
        </div>
      </div>

      <div className="pt-10">
        {!hydrated ? (
          <div className="grid grid-cols-2 gap-6 xl:grid-cols-3">
            <Skeleton className="h-52" />
            <Skeleton className="h-52" />
          </div>
        ) : contracts.length === 0 ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Inbox />
              </EmptyMedia>
              <EmptyTitle className="font-heading text-xl">
                No contracts yet
              </EmptyTitle>
              <EmptyDescription>
                Add your first contract — paste an ABI and address, then hit
                Generate to get its interaction page.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="grid grid-cols-2 gap-6 xl:grid-cols-3">
            {contracts.map((contract) => (
              <ContractCard
                key={contract.id}
                contract={contract}
                onRemove={removeContract}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
