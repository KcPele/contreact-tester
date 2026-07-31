"use client";

import { ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { QuarantineView } from "@/lib/testing/quarantine";

/**
 * Quarantine list. Release is always an explicit action — nothing leaves
 * because time passed — and a stale entry is called out so the list cannot
 * quietly become a graveyard.
 */
export function QualityQuarantine({
  views,
  onRelease,
}: {
  views: QuarantineView[];
  onRelease: (testCaseId: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldAlert className="size-4" /> Quarantine
          <Badge variant="outline">{views.length}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {views.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing quarantined. A flaky test can be quarantined from the flaky list so it keeps
            running and stays visible without failing the gate.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {views.map((view) => (
              <li
                key={view.entry.testCaseId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{view.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {view.entry.reason} · {view.ageDays} day{view.ageDays === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {view.stale && <Badge variant="outline">Stale</Badge>}
                  {view.readyToRelease && (
                    <Badge variant="secondary"><ShieldCheck /> Steady again</Badge>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onRelease(view.entry.testCaseId)}
                  >
                    Release
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
