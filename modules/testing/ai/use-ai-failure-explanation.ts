"use client";

import { useMutation } from "@tanstack/react-query";
import { aiRequestErrorFrom } from "@/lib/ai/client-error";
import { mirrorTestRun } from "@/lib/stores/sync/evidence-sync";
import type { FailureAnalysisResult } from "@/lib/testing/ai/analysis-types";
import type { ApiTestRun } from "@/lib/testing/types";

/**
 * Asks the server to explain a failure it can load for itself.
 *
 * The run is mirrored first because the server refuses to analyse evidence the
 * caller supplied — it loads the run by id, scoped to the team. Mirroring is
 * idempotent, so this also covers runs that completed before the mirror
 * existed.
 *
 * `completedAt` travels as a staleness check: the run being explained must be
 * the exact one the reader is looking at, not a re-recorded version of it.
 */
export function useAiFailureExplanation(run: ApiTestRun) {
  const mutation = useMutation({
    mutationFn: async (): Promise<FailureAnalysisResult> => {
      if (!run.completedAt) {
        throw new Error("This run has not finished, so there is nothing to explain yet.");
      }
      await mirrorTestRun(run);
      const response = await fetch("/api/ai/explain-failure", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          backendId: run.backendId,
          runId: run.id,
          completedAt: run.completedAt,
        }),
      });
      const value: unknown = await response.json();
      if (!response.ok) throw aiRequestErrorFrom(value, "AI failure analysis failed.");
      return (value as { data: FailureAnalysisResult }).data;
    },
  });

  const failures = run.results.filter(
    (result) => result.status === "failed" || result.status === "error"
  ).length;

  return {
    explain: () => mutation.mutate(),
    result: mutation.data,
    isPending: mutation.isPending,
    error: mutation.error,
    /** Nothing to explain when nothing failed — the button says so. */
    available: failures > 0 && Boolean(run.completedAt),
    failures,
  };
}
