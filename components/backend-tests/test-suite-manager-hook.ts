"use client";

import { useMemo, useState } from "react";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";

export function useSuiteManager(backendId: string) {
  const [adding, setAdding] = useState(false);
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const profile = useAuthStore((state) => state.profiles[backendId]);
  const allEndpoints = useEndpointsStore((state) => state.endpoints);
  const allTestCases = useApiTestsStore((state) => state.testCases);
  const allSuites = useApiTestsStore((state) => state.suites);

  const endpoints = useMemo(
    () => allEndpoints.filter(
      (endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId
    ),
    [allEndpoints, backendId, defaultProfileId]
  );
  const endpointIds = useMemo(
    () => new Set(endpoints.map((endpoint) => endpoint.id)),
    [endpoints]
  );
  const testCases = useMemo(
    () => allTestCases.filter((testCase) => endpointIds.has(testCase.endpointId)),
    [allTestCases, endpointIds]
  );
  const suites = useMemo(
    () => allSuites.filter((suite) => suite.backendId === backendId),
    [allSuites, backendId]
  );
  const hasAuthentication = Boolean(
    profile && profile.flows[profile.authType].steps.length > 0
  );

  return { endpoints, testCases, suites, hasAuthentication, adding, setAdding };
}
