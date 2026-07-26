import { ArrowRightLeft } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ApiTestRunComparison } from "@/lib/testing/run-comparison";

const LABELS = {
  "new-regression": "Regression",
  fix: "Fixed",
  "unchanged-failure": "Still failing",
  "unchanged-pass": "Still passing",
  "status-change": "Status changed",
  added: "Added",
  removed: "Removed",
} as const;

export function QualityRunComparison({
  comparison,
  error,
}: {
  comparison?: ApiTestRunComparison;
  error?: string;
}) {
  if (error) {
    return (
      <Alert variant="destructive">
        <ArrowRightLeft />
        <AlertTitle>Comparison unavailable</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }
  if (!comparison) {
    return (
      <Card>
        <CardHeader><CardTitle>Latest comparison</CardTitle></CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Complete at least two runs to compare regressions, fixes, latency, and payload size.
        </CardContent>
      </Card>
    );
  }
  const notable = comparison.cases.filter(
    ({ classification }) => classification !== "unchanged-pass"
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ArrowRightLeft className="size-4" /> Latest comparison
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Badge variant="destructive">{comparison.summary.newRegressions} regressions</Badge>
          <Badge variant="outline">{comparison.summary.fixes} fixes</Badge>
          <Badge variant="secondary">{comparison.summary.unchangedFailures} still failing</Badge>
        </div>
        {notable.length === 0 ? (
          <p className="text-sm text-muted-foreground">No behavior changes between the latest runs.</p>
        ) : (
          <div className="divide-y rounded-lg border">
            {notable.slice(0, 12).map((item) => (
              <div key={item.testCaseId} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span className="min-w-0 truncate font-medium">{item.testCaseName}</span>
                <div className="flex items-center gap-2">
                  {item.latency?.thresholdExceeded ? (
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {item.latency.delta > 0 ? "+" : ""}{item.latency.delta} ms
                    </span>
                  ) : null}
                  <Badge variant={item.classification === "new-regression" ? "destructive" : "outline"}>
                    {LABELS[item.classification]}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
