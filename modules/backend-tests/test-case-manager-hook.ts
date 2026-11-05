"use client";

import { useMemo, useState } from "react";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useEndpointFilter } from "@/modules/backend-panel/hooks/use-endpoint-filter";
import { countCasesByEndpoint, filterByCoverage, type CoverageFilter } from "./test-case-coverage";

export function useTestCaseManager(backendId: string) {
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const profile = useAuthStore((state) => state.profiles[backendId]);
  const allEndpoints = useEndpointsStore((state) => state.endpoints);
  const endpoints = useMemo(
    () => allEndpoints.filter(
      (endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId
    ),
    [allEndpoints, backendId, defaultProfileId]
  );
  const hasAuthentication = Boolean(
    profile && profile.flows[profile.authType].steps.length > 0
  );
  const allCases = useApiTestsStore((state) => state.testCases);
  const [bulkOpen, setBulkOpen] = useState(false);
  const testCases = useMemo(() => {
    const endpointIds = new Set(endpoints.map((endpoint) => endpoint.id));
    return allCases.filter((testCase) => endpointIds.has(testCase.endpointId));
  }, [allCases, endpoints]);

  const caseCounts = useMemo(() => countCasesByEndpoint(testCases), [testCases]);
  const covered = useMemo(
    () => endpoints.filter((endpoint) => (caseCounts.get(endpoint.id) ?? 0) > 0).length,
    [endpoints, caseCounts]
  );
  const filter = useEndpointFilter(endpoints);
  const [coverage, setCoverage] = useState<CoverageFilter>("all");
  const visible = useMemo(
    () => filterByCoverage(filter.visible, caseCounts, coverage),
    [filter.visible, caseCounts, coverage]
  );

  return {
    endpoints,
    visible,
    caseCounts,
    covered,
    filter,
    coverage,
    setCoverage,
    hasAuthentication,
    testCases,
    bulkOpen,
    setBulkOpen,
  };
}
