"use client";

import { useState } from "react";
import { endpointToTarget } from "@/modules/audits/utils/endpoint-targets";
import { parseCustomTargets } from "@/modules/audits/utils/build-targets";
import type { ScanTarget } from "@/lib/audit/types";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";

/** Builds automation scan targets from a saved backend or pasted URLs. */
export function useScanTargetImport(onTargets: (targets: ScanTarget[], subject: string) => void) {
  const profiles = useAuthStore((state) => state.profiles);
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const endpoints = useEndpointsStore((state) => state.endpoints);
  const [backendId, setBackendId] = useState(defaultProfileId);
  const [withAuth, setWithAuth] = useState(false);
  const [pasted, setPasted] = useState("");

  function importBackend() {
    const profile = profiles[backendId];
    if (!profile) return;
    const targets = endpoints
      .filter((endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId)
      .map((endpoint) => endpointToTarget(endpoint, profile, withAuth))
      .filter((target): target is ScanTarget => target !== null)
      .slice(0, 50);
    onTargets(targets, profile.baseUrl || targets[0]?.url || profile.name);
  }

  function importPasted() {
    const { targets } = parseCustomTargets(pasted);
    onTargets(targets.slice(0, 50), targets[0] ? new URL(targets[0].url).origin : "");
  }

  return { profiles: Object.values(profiles), backendId, setBackendId, withAuth, setWithAuth, pasted, setPasted, importBackend, importPasted };
}
