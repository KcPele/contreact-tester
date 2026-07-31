"use client";

import { Bot } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AiDraftQualityMetrics } from "@/lib/testing/ai/draft-telemetry";

/**
 * Whether the generator is worth its cost.
 *
 * Volume is not a success measure: fifty drafts nobody keeps costs money and
 * reviewer attention for nothing. Acceptance is, so it leads — and the spend
 * that bought nothing is stated beside it rather than folded into a total.
 *
 * Until generations are recorded the panel says so instead of showing 100%.
 */
export function AiQualityPanel({ metrics }: { metrics: AiDraftQualityMetrics }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bot className="size-4" /> AI draft quality
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!metrics.measurable ? (
          <p className="text-sm text-muted-foreground">
            No generation has been recorded for this backend yet. Acceptance cannot be measured
            from approvals alone — it would always read 100%.
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Metric
                label="Acceptance"
                value={
                  metrics.acceptanceBasisPoints === null
                    ? "—"
                    : `${(metrics.acceptanceBasisPoints / 100).toFixed(0)}%`
                }
                detail={`${metrics.approved} of ${metrics.generated} drafts kept`}
              />
              <Metric
                label="Cost per accepted case"
                value={
                  metrics.costPerAcceptedUsd === null
                    ? "—"
                    : `$${metrics.costPerAcceptedUsd.toFixed(4)}`
                }
                detail={`$${metrics.totalCostUsd.toFixed(4)} spent in total`}
              />
              <Metric
                label="Spent on rejected drafts"
                value={`$${metrics.wastedCostUsd.toFixed(4)}`}
                detail={`${metrics.rejected} draft(s) discarded`}
              />
            </div>

            {metrics.byModel.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-muted-foreground">By model</span>
                <ul className="flex flex-col gap-1">
                  {metrics.byModel.map((entry) => (
                    <li
                      key={entry.resolvedModel}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <span className="min-w-0 truncate font-mono text-xs">
                        {entry.resolvedModel}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {entry.acceptanceBasisPoints === null
                          ? "—"
                          : `${(entry.acceptanceBasisPoints / 100).toFixed(0)}%`}{" "}
                        · {entry.approved}/{entry.generated} · ${entry.totalCostUsd.toFixed(4)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-heading text-2xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 truncate text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}
