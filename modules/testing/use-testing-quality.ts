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

export function useTestingQuality(backendId: string) {
  const hydrated = useHydrated();
  const endpoints = useEndpointsStore((state) => state.endpoints);
  const testCases = useApiTestsStore((state) => state.testCases);
  const allRuns = useTestRunsStore((state) => state.runs);
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);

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
    return {
      hydrated,
      runs,
      trend: aggregateRunHistory(runs, { windowSize: 20 }),
      comparison,
      comparisonError,
      coverage: aggregateApiCoverage({
        endpoints: backendEndpoints,
        testCases: backendCases,
        runs,
      }),
      flaky: detectFlakyTests(runs, {
        minimumSamples: 3,
        minimumTransitions: 2,
        windowSize: 20,
      }).filter(({ flaky }) => flaky),
      caseNames: new Map(backendCases.map(({ id, name }) => [id, name])),
    };
  }, [allRuns, backendId, defaultProfileId, endpoints, hydrated, testCases]);
}
