import { emitProgress, type TestProgressCallback } from "./progress";
import type { RunnerDependencies, RunnerOptions } from "./case-runner";
import { redactAndBoundLabel } from "./evidence";
import { immutableSnapshot } from "./snapshots";
import type { ApiTestRun, TestCaseRunResult } from "./types";

export type RunCompletionInput = {
  id: string;
  suiteId?: string;
  workflowId?: string;
  environmentId?: string;
  dataTableId?: string;
  backendId: string;
  name: string;
  trigger: ApiTestRun["trigger"];
  startedAt: Date;
  completedAt: Date;
  canceled: boolean;
  results: readonly TestCaseRunResult[];
};

export function emitRunProgress(
  callback: TestProgressCallback | undefined,
  runId: string,
  state: "queued" | "running" | "completed",
  dependencies: RunnerDependencies,
  status?: ApiTestRun["status"]
): void {
  if (!callback) return;
  emitProgress(callback, {
    scope: "run",
    state,
    runId,
    timestamp: dependencies.now().toISOString(),
    ...(status ? { status } : {}),
  });
}

export function summarizeResults(results: readonly TestCaseRunResult[]) {
  return results.reduce(
    (summary, result) => {
      summary.total += 1;
      summary.durationMs += result.durationMs;
      if (result.status === "passed") summary.passed += 1;
      if (result.status === "failed") summary.failed += 1;
      if (result.status === "error") summary.errors += 1;
      if (result.status === "skipped") summary.skipped += 1;
      return summary;
    },
    { total: 0, passed: 0, failed: 0, errors: 0, skipped: 0, durationMs: 0 }
  );
}

export function completeRun(
  input: RunCompletionInput,
  dependencies: RunnerDependencies,
  options: Pick<RunnerOptions, "evidence" | "onProgress">
): ApiTestRun {
  const counts = summarizeResults(input.results);
  const status: ApiTestRun["status"] = input.canceled
    ? "canceled"
    : counts.failed > 0 || counts.errors > 0
      ? "failed"
      : "passed";
  const name = redactAndBoundLabel(input.name, options.evidence);
  const run = immutableSnapshot({
    id: input.id,
    suiteId: input.suiteId,
    workflowId: input.workflowId,
    environmentId: input.environmentId,
    dataTableId: input.dataTableId,
    backendId: input.backendId,
    name: name.value,
    ...(name.truncation ? { nameTruncation: name.truncation } : {}),
    trigger: input.trigger,
    status,
    startedAt: input.startedAt.toISOString(),
    completedAt: input.completedAt.toISOString(),
    durationMs: counts.durationMs,
    total: counts.total,
    passed: counts.passed,
    failed: counts.failed,
    errors: counts.errors,
    skipped: counts.skipped,
    results: [...input.results],
  });
  emitRunProgress(options.onProgress, input.id, "completed", dependencies, status);
  return run;
}
