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
import type { SavedContract } from "@/components/dashboard/types";
import { useAutoReads } from "./hooks/use-auto-reads";
import { FunctionCard } from "./function-card";
import { formatCallError, formatResult } from "./utils/format-result";
import type { FunctionMeta } from "./types";

export function ReadSection({
  contract,
  autoReads,
  reads,
}: {
  contract: SavedContract;
  autoReads: FunctionMeta[];
  reads: FunctionMeta[];
}) {
  const auto = useAutoReads(
    contract.address,
    contract.abi,
    contract.chainId,
    autoReads
  );

  return (
    <div className="flex flex-col gap-6">
      {autoReads.length > 0 ? (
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
                onClick={() => auto.refetch()}
                disabled={auto.isLoading || auto.isRefetching}
              >
                <RefreshCw />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-x-8 gap-y-3 lg:grid-cols-2">
              {auto.results.map(({ meta, result, error }) => (
                <div
                  key={meta.signature}
                  className="flex items-baseline justify-between gap-4 border-b border-dashed pb-2"
                >
                  <dt className="font-mono text-xs text-muted-foreground">
                    {meta.fn.name}
                  </dt>
                  <dd className="max-w-[60%] truncate text-right font-mono text-xs">
                    {auto.isLoading ? (
                      <Skeleton className="h-4 w-24" />
                    ) : error ? (
                      <span
                        className="text-destructive"
                        title={formatCallError(error)}
                      >
                        error
                      </span>
                    ) : (
                      <span title={formatResult(result)}>
                        {formatResult(result)}
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      ) : null}

      {reads.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-lg">
              Read functions
            </CardTitle>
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
      ) : null}
    </div>
  );
}
