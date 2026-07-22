"use client";

import { useMemo } from "react";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";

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
  return { endpoints, hasAuthentication };
}
