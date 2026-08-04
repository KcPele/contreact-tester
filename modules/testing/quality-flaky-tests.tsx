"use client";

import { Activity, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { selectQuarantine, useQuarantineStore } from "@/lib/stores/quarantine-store";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { FlakyTestAnalysis } from "@/lib/testing/history-analytics";

export function QualityFlakyTests({
  tests,
  caseNames,
  backendId,
}: {
  tests: FlakyTestAnalysis[];
  caseNames: ReadonlyMap<string, string>;
  backendId: string;
}) {
  const quarantine = useQuarantineStore((state) => state.quarantine);
  const quarantined = useQuarantineStore((state) => selectQuarantine(state, backendId));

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
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant="outline">{test.confidence} confidence</Badge>
                  {quarantined.some((entry) => entry.testCaseId === test.testCaseId) ? (
                    <Badge variant="secondary">Quarantined</Badge>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => quarantine(backendId, {
                        testCaseId: test.testCaseId,
                        reason: test.reasons[0] ?? "Flaky",
                      })}
                    >
                      <ShieldAlert data-icon="inline-start" /> Quarantine
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
