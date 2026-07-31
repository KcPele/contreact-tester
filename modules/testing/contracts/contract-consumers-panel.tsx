"use client";

import { ShieldCheck, Trash2, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  CONSUMER_VIOLATION_LABELS,
  type ConsumerContract,
  type DeploymentDecision,
} from "@/lib/contracts-api/consumer-contract";

/**
 * Who depends on this API, and whether shipping would break them.
 *
 * The verdict leads because it is the question people actually have. What sits
 * under it is the reason — named consumer, named operation, named field — so
 * "not safe" is a work item rather than a veto.
 *
 * The consumer count is shown beside the verdict on purpose: "safe" means every
 * *recorded* consumer verified, and says nothing about consumers nobody
 * recorded.
 */
export function ContractConsumersPanel({
  contracts,
  decision,
  onRemove,
}: {
  contracts: readonly ConsumerContract[];
  decision: DeploymentDecision;
  onRemove: (id: string) => void;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="size-4" /> Consumers
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {contracts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No consumer has been recorded. Nothing is known about who depends on this API, which
            is not the same as nothing depending on it.
          </p>
        ) : (
          <>
            <div
              className={`flex flex-wrap items-center gap-2 rounded-lg border p-3 ${
                decision.safeToDeploy
                  ? "border-success/40 bg-success/10"
                  : "border-destructive/40 bg-destructive/5"
              }`}
            >
              <ShieldCheck
                className={`size-4 ${decision.safeToDeploy ? "text-success" : "text-destructive"}`}
              />
              <span className="text-sm font-medium">
                {decision.safeToDeploy
                  ? "Safe to deploy against every recorded consumer"
                  : `Not safe to deploy — ${decision.totalViolations} violation(s)`}
              </span>
              <span className="text-xs text-muted-foreground">
                {decision.consumersChecked} consumer(s) checked
              </span>
            </div>

            <ul className="flex flex-col gap-2">
              {decision.verifications.map((verification) => {
                const contract = contracts.find(
                  (entry) => entry.consumerName === verification.consumerName
                );
                return (
                  <li key={verification.consumerName} className="rounded-lg border p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium">
                            {verification.consumerName}
                          </span>
                          <Badge
                            className={
                              verification.safeToDeploy
                                ? "border-success/40 bg-success/10 text-success"
                                : "bg-destructive/10 text-destructive"
                            }
                          >
                            {verification.safeToDeploy ? "compatible" : "breaks"}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {contract?.expectations.length ?? 0} expectation(s) ·{" "}
                          {verification.verified} verified
                          {verification.unverifiable.length > 0
                            ? ` · ${verification.unverifiable.length} unverifiable`
                            : ""}
                        </p>
                      </div>
                      {contract ? (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => onRemove(contract.id)}
                          aria-label={`Remove ${verification.consumerName}`}
                        >
                          <Trash2 />
                        </Button>
                      ) : null}
                    </div>

                    {verification.violations.length > 0 ? (
                      <ul className="mt-2 flex flex-col gap-1">
                        {verification.violations.map((violation, index) => (
                          <li
                            key={`${violation.kind}-${violation.operationKey}-${index}`}
                            className="text-xs"
                          >
                            <Badge variant="outline" className="mr-2">
                              {CONSUMER_VIOLATION_LABELS[violation.kind]}
                            </Badge>
                            <span className="text-muted-foreground">
                              {violation.detail} {violation.consumerImpact}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
