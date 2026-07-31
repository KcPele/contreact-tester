"use client";

import { useMutation } from "@tanstack/react-query";
import { aiRequestErrorFrom } from "@/lib/ai/client-error";
import { mirrorTestingProject } from "@/lib/stores/sync/evidence-sync";
import { buildCoverageEvidence } from "@/lib/testing/ai/coverage-evidence";
import { operationsFromProject } from "@/lib/testing/ai/project-operations";
import type { CoverageAnalysisResult } from "@/lib/testing/ai/analysis-types";
import type { TestingProjectManifest } from "@/lib/testing/project-manifest";

/**
 * Asks the server which coverage gaps matter most.
 *
 * The project is mirrored first, then the client computes the snapshot hash
 * from exactly the same function the server uses. The server recomputes it from
 * its own copy and rejects a mismatch, so an analysis can never be produced
 * against a project that has since changed — a stale gap list would send people
 * to write tests for endpoints that no longer exist.
 */
export function useAiCoverageGaps(
  backendId: string,
  buildManifest: () => Promise<TestingProjectManifest>
) {
  const mutation = useMutation({
    mutationFn: async (): Promise<CoverageAnalysisResult> => {
      const manifest = await buildManifest();
      const snapshot = operationsFromProject({
        teamId: "local",
        backendId,
        manifest,
      });
      if (!snapshot) {
        throw new Error("This backend's project could not be prepared for analysis.");
      }
      const evidence = buildCoverageEvidence(snapshot);
      if (evidence.evidence.gaps.length === 0) {
        throw new Error(
          "No deterministic coverage gap remains, so there is nothing to prioritise."
        );
      }
      const mirrored = await mirrorTestingProject(backendId, manifest);
      if (!mirrored) {
        throw new Error("The project could not be mirrored for analysis. Are you signed in?");
      }
      const response = await fetch("/api/ai/coverage-gaps", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ backendId, snapshotHash: evidence.inputHash }),
      });
      const value: unknown = await response.json();
      if (!response.ok) throw aiRequestErrorFrom(value, "AI coverage analysis failed.");
      return (value as { data: CoverageAnalysisResult }).data;
    },
  });

  return {
    analyze: () => mutation.mutate(),
    result: mutation.data,
    isPending: mutation.isPending,
    error: mutation.error,
  };
}
