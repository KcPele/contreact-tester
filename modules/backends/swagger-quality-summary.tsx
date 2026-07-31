"use client";

import { useMemo } from "react";
import { ClipboardCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { lintSpecQuality, type SpecQualityGrade } from "@/lib/testing/spec-quality";

/**
 * Spec quality at import time, before anything is generated from it.
 *
 * Generating from an incomplete spec produces confident, incomplete coverage,
 * and the cheapest moment to learn that is the moment before importing. Unlike
 * the headless lint, this scores descriptions and examples too — they are still
 * present here and only dropped later by the portable format.
 */

const GRADE_STYLES: Record<SpecQualityGrade, string> = {
  excellent: "border-success/40 bg-success/10 text-success",
  good: "border-success/40 bg-success/10 text-success",
  fair: "bg-muted text-muted-foreground",
  poor: "bg-destructive/10 text-destructive",
  unknown: "bg-muted text-muted-foreground",
};

/** Planned endpoints have no id yet; the operation itself is a stable key. */
type PlannedEndpoint = Omit<EndpointConfig, "id"> & { id?: string };

export function SwaggerQualitySummary({
  endpoints,
}: {
  endpoints: readonly PlannedEndpoint[];
}) {
  const report = useMemo(
    () =>
      lintSpecQuality(
        endpoints.map((endpoint) => ({
          ...endpoint,
          id: endpoint.id ?? `${endpoint.method} ${endpoint.url}`,
        }))
      ),
    [endpoints]
  );
  if (report.endpointCount === 0) return null;

  const failing = report.rules
    .filter((rule) => rule.failures > 0)
    .sort((left, right) => right.failures - left.failures);

  return (
    <Collapsible className="rounded-lg border p-3">
      <CollapsibleTrigger className="flex w-full flex-wrap items-center gap-2 text-left">
        <ClipboardCheck className="size-4 shrink-0" />
        <span className="text-sm font-medium">Spec quality</span>
        <span className="font-heading text-sm font-semibold tabular-nums">
          {report.scoreBasisPoints === null
            ? "—"
            : `${(report.scoreBasisPoints / 100).toFixed(0)}%`}
        </span>
        <Badge className={GRADE_STYLES[report.grade]}>{report.grade}</Badge>
        <span className="text-xs text-muted-foreground">
          {report.counts.error} error · {report.counts.warning} warning ·{" "}
          {report.counts.info} info
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2 flex flex-col gap-2">
        <p className="text-xs text-muted-foreground">
          Tests generated from this spec can only be as complete as what it declares.
        </p>
        {failing.length === 0 ? (
          <p className="text-xs text-muted-foreground">Every rule passed.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {failing.slice(0, 8).map((rule) => (
              <li
                key={rule.ruleId}
                className="flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span className="min-w-0 truncate">
                  <Badge
                    variant={rule.severity === "error" ? "destructive" : "outline"}
                    className="mr-2"
                  >
                    {rule.severity}
                  </Badge>
                  {rule.title}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {rule.failures}/{rule.applicable}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
