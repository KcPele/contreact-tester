"use client";

import { GitCommit } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AutomationRun } from "@/lib/automations/types";
import { cn } from "@/lib/utils";
import { duration, relativeTime } from "@/modules/audits/utils/format";
import { RunStatusBadge } from "../run-status-badge";

export function RunHistory({ runs, selectedId, onSelect }: { runs: readonly AutomationRun[]; selectedId?: string; onSelect: (run: AutomationRun) => void }) {
  return (
    <Card>
      <CardHeader><CardTitle>Run history</CardTitle></CardHeader>
      <CardContent>
        {runs.length === 0 ? <p className="text-sm text-muted-foreground">No runs yet — press Run now or wait for a trigger.</p> : (
          <ul className="divide-y rounded-lg border">
            {runs.map((run) => (
              <li key={run.id}>
                <button type="button" onClick={() => onSelect(run)} className={cn("flex w-full flex-col gap-1 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/50", selectedId === run.id && "bg-muted")}>
                  <span className="flex flex-wrap items-center gap-2">
                    <RunStatusBadge status={run.status} />
                    <Badge variant="outline" className="capitalize">{run.trigger}</Badge>
                    <span className="text-xs text-muted-foreground">{relativeTime(run.startedAt)} · {duration(run.durationMs)}</span>
                  </span>
                  <span className="text-xs">{run.summary}</span>
                  {run.commit ? (
                    <span className="flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                      <GitCommit className="size-3" /> {run.commit.repository}@{run.commit.branch} {run.commit.sha.slice(0, 7)}{run.commit.message ? ` — ${run.commit.message}` : ""}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
