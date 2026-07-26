import { ChartNoAxesColumnIncreasing } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ApiCoverageReport, CoverageAggregateMetric } from "@/lib/testing/coverage-analytics";

function percent(metric: CoverageAggregateMetric) {
  return metric.basisPoints === null ? "Unknown" : `${(metric.basisPoints / 100).toFixed(0)}%`;
}

export function QualityCoverage({ coverage }: { coverage: ApiCoverageReport }) {
  const metrics = [
    ["Operations", coverage.aggregate.operations],
    ["Documented statuses", coverage.aggregate.documentedStatuses],
    ["Authentication negatives", coverage.aggregate.authNegative],
    ["Required inputs", coverage.aggregate.requiredInput],
    ["Invalid types", coverage.aggregate.invalidType],
    ["Live exercised", coverage.aggregate.liveExercised],
  ] as const;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ChartNoAxesColumnIncreasing className="size-4" /> API coverage
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {metrics.map(([label, metric]) => (
            <div key={label} className="rounded-lg border bg-muted/20 p-3">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 font-heading text-lg font-semibold tabular-nums">{percent(metric)}</p>
              <p className="text-xs text-muted-foreground">
                {metric.covered}/{metric.known} known covered
                {metric.unknown ? ` · ${metric.unknown} unknown` : ""}
              </p>
            </div>
          ))}
        </div>
        {coverage.endpoints.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add endpoints to begin measuring coverage.</p>
        ) : (
          <div className="divide-y rounded-lg border">
            {coverage.endpoints.map((endpoint) => (
              <div key={endpoint.endpointId} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span className="min-w-0 truncate font-mono text-xs">{endpoint.operationKey}</span>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={endpoint.operation === "covered" ? "outline" : "secondary"}>
                    {endpoint.operation}
                  </Badge>
                  <Badge variant="outline">live: {endpoint.liveExercised}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
