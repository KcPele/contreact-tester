"use client";

import { useMemo } from "react";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import {
  selectRunsForBackend,
  useTestRunsStore,
} from "@/lib/stores/test-runs-store";
import { aggregateApiCoverage } from "@/lib/testing/coverage-analytics";
import {
  aggregateRunHistory,
  detectFlakyTests,
} from "@/lib/testing/history-analytics";
import { compareApiTestRuns } from "@/lib/testing/run-comparison";
import { aggregateCoverageTaxonomy } from "@/lib/testing/coverage-taxonomy";
import { buildQualityKpis } from "@/lib/testing/quality-kpis";
import { buildQuarantineViews } from "@/lib/testing/quarantine";
import { selectQuarantine, useQuarantineStore } from "@/lib/stores/quarantine-store";

export function useTestingQuality(backendId: string) {
  const hydrated = useHydrated();
  const endpoints = useEndpointsStore((state) => state.endpoints);
  const testCases = useApiTestsStore((state) => state.testCases);
  const allRuns = useTestRunsStore((state) => state.runs);
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const quarantineState = useQuarantineStore((state) => state.byBackend);

  return useMemo(() => {
    const backendEndpoints = endpoints.filter(
      (endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId
    );
    const endpointIds = new Set(backendEndpoints.map(({ id }) => id));
    const backendCases = testCases.filter(({ endpointId }) => endpointIds.has(endpointId));
    const runs = selectRunsForBackend(allRuns, backendId);
    let comparison;
    let comparisonError: string | undefined;
    if (runs.length >= 2) {
      try {
        comparison = compareApiTestRuns(runs[1], runs[0], {
          latency: { absolute: 50, relativeBasisPoints: 1_000 },
          payloadBytes: { absolute: 1_024, relativeBasisPoints: 1_000 },
        });
      } catch (error) {
        comparisonError = error instanceof Error
          ? error.message
          : "The latest runs could not be compared.";
      }
    }
    const flakyAnalyses = detectFlakyTests(runs, {
      minimumSamples: 3,
      minimumTransitions: 2,
      windowSize: 20,
    });
    const caseNames = new Map(backendCases.map(({ id, name }) => [id, name]));
    const trend = aggregateRunHistory(runs, { windowSize: 20 });
    const taxonomy = aggregateCoverageTaxonomy({
      endpoints: backendEndpoints,
      testCases: backendCases,
    });
    const quarantineViews = buildQuarantineViews({
      entries: selectQuarantine({ byBackend: quarantineState } as never, backendId),
      analyses: flakyAnalyses,
      names: caseNames,
      now: new Date(),
    });
    return {
      hydrated,
      runs,
      trend,
      comparison,
      comparisonError,
      coverage: aggregateApiCoverage({
        endpoints: backendEndpoints,
        testCases: backendCases,
        runs,
      }),
      flaky: flakyAnalyses.filter(({ flaky }) => flaky),
      caseNames,
      taxonomy,
      quarantine: quarantineViews,
      kpis: buildQualityKpis({
        trend,
        coverage: taxonomy,
        ...(comparison ? { comparison } : {}),
        quarantine: quarantineViews,
        ...(runs[0] ? { latestRun: runs[0] } : {}),
        // AI acceptance is deliberately absent: only approvals are persisted,
        // so approved/generated would always compute to 100%. A false metric is
        // worse than a missing one.
      }),
    };
  }, [
    allRuns, backendId, defaultProfileId, endpoints, hydrated, testCases,
    quarantineState,
  ]);
}
