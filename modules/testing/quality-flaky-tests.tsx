import { Activity } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { FlakyTestAnalysis } from "@/lib/testing/history-analytics";

export function QualityFlakyTests({
  tests,
  caseNames,
}: {
  tests: FlakyTestAnalysis[];
  caseNames: ReadonlyMap<string, string>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Activity className="size-4" /> Flaky tests
        </CardTitle>
      </CardHeader>
      <CardContent>
        {tests.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No pass/fail oscillation has crossed the minimum evidence threshold.
          </p>
        ) : (
          <div className="divide-y rounded-lg border">
            {tests.map((test) => (
              <div key={test.testCaseId} className="flex flex-wrap items-start justify-between gap-2 p-3 text-sm">
                <div>
                  <p className="font-medium">{caseNames.get(test.testCaseId) ?? test.testCaseId}</p>
                  <p className="text-xs text-muted-foreground">{test.reasons[0]}</p>
                </div>
                <Badge variant="outline">{test.confidence} confidence</Badge>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
