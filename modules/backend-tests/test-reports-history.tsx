import { Clock3, FileClock, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import type { ApiTestRun } from "@/lib/testing/types";
import {
  formatDuration,
  formatRunDate,
  isRunActive,
  runStatusLabel,
} from "./test-reports-utils";

function HistoryStatus({ run }: { run: ApiTestRun }) {
  const active = isRunActive(run);
  return (
    <Badge variant={run.status === "failed" ? "destructive" : "outline"}>
      {active ? <Loader2 className="animate-spin" /> : null}
      {runStatusLabel(run.status)}
    </Badge>
  );
}

export function TestReportsHistory({
  runs,
  selectedRunId,
  onSelect,
}: {
  runs: ApiTestRun[];
  selectedRunId?: string;
  onSelect: (runId: string) => void;
}) {
  if (runs.length === 0) {
    return (
      <Empty className="min-h-64 border">
        <EmptyHeader>
          <EmptyMedia variant="icon"><FileClock /></EmptyMedia>
          <EmptyTitle>No test runs yet</EmptyTitle>
          <EmptyDescription>
            Completed and in-progress automated runs will appear here with durable,
            redacted evidence.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-2" aria-label="Test run history">
      {runs.map((run) => (
        <Button
          key={run.id}
          type="button"
          variant={run.id === selectedRunId ? "secondary" : "ghost"}
          className="h-auto w-full items-start justify-start whitespace-normal px-3 py-3 text-left"
          onClick={() => onSelect(run.id)}
        >
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <span className="flex w-full items-start justify-between gap-2">
              <span className="truncate font-medium">{run.name}</span>
              <HistoryStatus run={run} />
            </span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Clock3 className="size-3" /> {formatRunDate(run.startedAt)}
              </span>
              <span>{formatDuration(run.durationMs)}</span>
              <span>{run.passed}/{run.total} passed</span>
            </span>
          </span>
        </Button>
      ))}
    </div>
  );
}
