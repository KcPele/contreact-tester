"use client";

import { RefreshCw } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DraggableValue } from "@/components/shared/draggable-value";
import { FloatableCard } from "@/components/panels/floatable-card";
import type { SavedContract } from "@/components/dashboard/types";
import { useAutoReads } from "./hooks/use-auto-reads";
import { FunctionCard } from "./function-card";
import { formatCallError, formatResult } from "./utils/format-result";
import type { FunctionMeta } from "./types";

/** Zero-input getters, auto-fetched — each value draggable. */
export function ContractStateCard({
  contract,
  autoReads,
}: {
  contract: SavedContract;
  autoReads: FunctionMeta[];
}) {
  const auto = useAutoReads(
    contract.id,
    contract.address,
    contract.abi,
    contract.chainId,
    autoReads
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex flex-col gap-1.5">
            <CardTitle className="font-heading text-lg">
              Contract state
            </CardTitle>
            <CardDescription>
              Zero-input getters, fetched automatically.
            </CardDescription>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Refresh contract state"
            className="mr-8"
            onClick={() => auto.refetch()}
            disabled={auto.isLoading || auto.isRefetching}
          >
            <RefreshCw />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-3 lg:grid-cols-2">
          {auto.results.map(({ meta, result, error, resultKey }) => (
            <div
              key={meta.signature}
              className="flex items-center justify-between gap-4 border-b border-dashed pb-2"
            >
              <dt className="font-mono text-xs text-muted-foreground">
                {meta.fn.name}
              </dt>
              <dd className="flex max-w-[60%] justify-end font-mono text-xs">
                {auto.isLoading ? (
                  <Skeleton className="h-4 w-24" />
                ) : error ? (
                  <span
                    className="text-destructive"
                    title={formatCallError(error)}
                  >
                    error
                  </span>
                ) : result === undefined ? (
                  <span className="text-muted-foreground">—</span>
                ) : (
                  <DraggableValue
                    source={{ kind: "contract", sourceId: resultKey, path: "" }}
                    value={result}
                    display={formatResult(result)}
                  />
                )}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

/** Getters that take inputs. */
export function ReadFnsCard({
  contract,
  reads,
}: {
  contract: SavedContract;
  reads: FunctionMeta[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading text-lg">Read functions</CardTitle>
        <CardDescription>
          Getters that take inputs — fill the parameters and query.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Accordion type="multiple">
          {reads.map((meta) => (
            <AccordionItem key={meta.signature} value={meta.signature}>
              <AccordionTrigger className="font-mono text-sm">
                {meta.fn.name}
              </AccordionTrigger>
              <AccordionContent>
                <FunctionCard contract={contract} meta={meta} />
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </CardContent>
    </Card>
  );
}

export function ReadSection({
  contract,
  autoReads,
  reads,
  floatable = false,
}: {
  contract: SavedContract;
  autoReads: FunctionMeta[];
  reads: FunctionMeta[];
  /** When true, each card gets its own pop-out control. */
  floatable?: boolean;
}) {
  const stateCard =
    autoReads.length > 0 ? (
      <ContractStateCard contract={contract} autoReads={autoReads} />
    ) : null;
  const readsCard =
    reads.length > 0 ? <ReadFnsCard contract={contract} reads={reads} /> : null;

  if (!floatable) {
    return (
      <div className="flex flex-col gap-6">
        {stateCard}
        {readsCard}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {stateCard ? (
        <FloatableCard
          kind="state"
          contractId={contract.id}
          label="Contract state"
          defaultHeight={420}
        >
          {stateCard}
        </FloatableCard>
      ) : null}
      {readsCard ? (
        <FloatableCard
          kind="read"
          contractId={contract.id}
          label="Read functions"
        >
          {readsCard}
        </FloatableCard>
      ) : null}
    </div>
  );
}
