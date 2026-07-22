import { Badge } from "@/components/ui/badge";
import type { ApiTestRun } from "@/lib/testing/types";
import { summarizeRun } from "@/lib/stores/test-runs-store";
import { formatDuration } from "./test-reports-utils";

export function TestReportsSummary({ run }: { run: ApiTestRun }) {
  const summary = summarizeRun(run);
  const counts = [
    ["Total", summary.total],
    ["Passed", summary.passed],
    ["Failed", summary.failed],
    ["Errored", summary.errors],
    ["Skipped", summary.skipped],
  ] as const;

  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
      {counts.map(([label, value]) => (
        <div key={label} className="rounded-lg border bg-muted/30 px-3 py-2">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 font-heading text-lg font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
      <div className="rounded-lg border bg-muted/30 px-3 py-2">
        <dt className="text-xs text-muted-foreground">Duration</dt>
        <dd className="mt-1 text-sm font-medium tabular-nums">
          {formatDuration(summary.durationMs)}
        </dd>
      </div>
      <div className="rounded-lg border bg-muted/30 px-3 py-2">
        <dt className="text-xs text-muted-foreground">Trigger</dt>
        <dd className="mt-1">
          <Badge variant="outline" className="capitalize">{summary.trigger}</Badge>
        </dd>
      </div>
    </dl>
  );
}
