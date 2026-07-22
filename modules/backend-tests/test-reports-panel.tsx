"use client";

import { FileClock, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiTestRun, TestCaseRunResult } from "@/lib/testing/types";
import { cn } from "@/lib/utils";
import { TestReportDetail } from "./test-report-detail";
import { TestReportsHistory } from "./test-reports-history";
import { useTestReportsPanelState } from "./test-reports-hooks";
import { TestReportsRemovalDialog } from "./test-reports-removal-dialog";

export type TestReportsPanelProps = {
  backendId: string;
  className?: string;
  onRerunRun?: (run: ApiTestRun) => void;
  onRerunCase?: (run: ApiTestRun, result: TestCaseRunResult) => void;
};

function TestReportsPanelHeader({
  showClear,
  onClear,
}: {
  showClear: boolean;
  onClear: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
          <FileClock className="size-5 text-muted-foreground" /> Test reports
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Redacted run history and assertion evidence for this backend.
        </p>
      </div>
      {showClear ? (
        <Button variant="outline" size="sm" className="text-destructive" onClick={onClear}>
          <Trash2 data-icon="inline-start" /> Clear history
        </Button>
      ) : null}
    </div>
  );
}

function TestReportsLoading() {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(14rem,0.32fr)_minmax(0,1fr)]" aria-label="Loading test reports">
      <Skeleton className="h-64 rounded-xl" />
      <Skeleton className="h-96 rounded-xl" />
    </div>
  );
}

/**
 * Backend-detail integration seam: render with `backendId={profile.id}` and
 * pass execution-owned rerun callbacks when Stream A/B wiring is available.
 */
export function TestReportsPanel({
  backendId,
  className,
  onRerunRun,
  onRerunCase,
}: TestReportsPanelProps) {
  const reports = useTestReportsPanelState(backendId);
  const selectedRun = reports.selectedRun;

  return (
    <section className={cn("flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 sm:p-5", className)}>
      <TestReportsPanelHeader
        showClear={reports.hydrated && reports.runs.length > 0}
        onClear={() => reports.setConfirmRemoval({ kind: "all" })}
      />

      {!reports.hydrated ? (
        <TestReportsLoading />
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(14rem,0.32fr)_minmax(0,1fr)]">
          <aside className="min-w-0 rounded-xl border bg-muted/20 p-2">
            <TestReportsHistory
              runs={reports.runs}
              selectedRunId={reports.selectedRun?.id}
              onSelect={reports.setSelectedRunId}
            />
          </aside>
          <div className="min-w-0 rounded-xl border p-3 sm:p-4">
            {selectedRun ? (
              <TestReportDetail
                key={selectedRun.id}
                run={selectedRun}
                onDelete={() => reports.setConfirmRemoval({ kind: "run", run: selectedRun })}
                onRerunRun={onRerunRun}
                onRerunCase={onRerunCase}
              />
            ) : (
              <div className="flex min-h-64 items-center justify-center px-4 text-center text-sm text-muted-foreground">
                Run an enabled test case to create the first report.
              </div>
            )}
          </div>
        </div>
      )}

      <TestReportsRemovalDialog
        removal={reports.confirmRemoval}
        runCount={reports.runs.length}
        onOpenChange={(open) => !open && reports.setConfirmRemoval(undefined)}
        onConfirm={reports.confirmDelete}
      />
    </section>
  );
}
