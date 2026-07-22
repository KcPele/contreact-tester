"use client";

import { useMemo, useState } from "react";
import type { ApiTestRun } from "@/lib/testing/types";
import {
  filterRunResults,
  selectRunsForBackend,
  type TestResultFilter,
  useTestRunsStore,
} from "@/lib/stores/test-runs-store";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { isRunActive } from "./test-reports-utils";

export type ConfirmReportRemoval =
  | { kind: "all" }
  | { kind: "run"; run: ApiTestRun };

export function useTestReportsPanelState(backendId: string) {
  const hydrated = useHydrated();
  const allRuns = useTestRunsStore((state) => state.runs);
  const deleteRun = useTestRunsStore((state) => state.deleteRun);
  const clearRuns = useTestRunsStore((state) => state.clearRuns);
  const runs = useMemo(
    () => selectRunsForBackend(allRuns, backendId),
    [allRuns, backendId]
  );
  const [selectedRunId, setSelectedRunId] = useState<string>();
  const [confirmRemoval, setConfirmRemoval] = useState<ConfirmReportRemoval>();
  const selectedRun = runs.find(({ id }) => id === selectedRunId) ?? runs[0];

  function confirmDelete() {
    if (!confirmRemoval) return;
    if (confirmRemoval.kind === "all") clearRuns(backendId);
    else deleteRun(confirmRemoval.run.id);
    setSelectedRunId(undefined);
    setConfirmRemoval(undefined);
  }

  return {
    hydrated,
    runs,
    selectedRun,
    setSelectedRunId,
    confirmRemoval,
    setConfirmRemoval,
    confirmDelete,
  };
}

export function useTestReportResults(run: ApiTestRun) {
  const [filter, setFilter] = useState<TestResultFilter>("all");
  return {
    filter,
    setFilter,
    visibleResults: filterRunResults(run.results, filter),
    active: isRunActive(run),
  };
}
