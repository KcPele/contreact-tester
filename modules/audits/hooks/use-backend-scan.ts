"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { BACKEND_CHECK_CATALOGUE, DEFAULT_BACKEND_CHECKS } from "@/lib/audit/checks/registry";
import type { AuditReport, ScanTarget } from "@/lib/audit/types";
import { useAuditReportsStore } from "@/lib/stores/audit-reports-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { parseCustomTargets } from "../utils/build-targets";
import { endpointToTarget } from "../utils/endpoint-targets";

/** State and submission for a backend endpoint security scan. */
export function useBackendScan() {
  const router = useRouter();
  const profiles = useAuthStore((state) => state.profiles);
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const endpoints = useEndpointsStore((state) => state.endpoints);
  const addReport = useAuditReportsStore((state) => state.addReport);

  const [backendId, setBackendId] = useState(defaultProfileId);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [checkIds, setCheckIds] = useState<string[]>(DEFAULT_BACKEND_CHECKS);
  const [withAuth, setWithAuth] = useState(true);
  const [customTargets, setCustomTargets] = useState("");
  const [authorized, setAuthorized] = useState(false);

  const profile = profiles[backendId] ?? profiles[defaultProfileId];
  const backendEndpoints = useMemo(
    () => endpoints.filter((endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId),
    [endpoints, backendId, defaultProfileId]
  );
  const selectedIds = useMemo(
    () => selected ?? new Set(backendEndpoints.map((endpoint) => endpoint.id)),
    [selected, backendEndpoints]
  );
  const custom = useMemo(() => parseCustomTargets(customTargets), [customTargets]);

  const targets = useMemo(() => {
    if (!profile) return custom.targets;
    const fromEndpoints = backendEndpoints
      .filter((endpoint) => selectedIds.has(endpoint.id))
      .map((endpoint) => endpointToTarget(endpoint, profile, withAuth))
      .filter((target): target is ScanTarget => target !== null);
    return [...fromEndpoints, ...custom.targets].slice(0, 100);
  }, [backendEndpoints, selectedIds, profile, withAuth, custom.targets]);

  const scan = useMutation({
    mutationFn: async (): Promise<AuditReport> => {
      const response = await fetch("/api/audit/scan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: profile?.name ?? "Backend scan", subject: profile?.baseUrl || targets[0]?.url || "custom", targets, checkIds, authorized }),
      });
      const body = (await response.json().catch(() => null)) as { ok: boolean; data?: AuditReport; error?: string } | null;
      if (!response.ok || !body?.ok || !body.data) throw new Error(body?.error ?? "Scan failed");
      return body.data;
    },
    onSuccess: (report) => {
      addReport(report);
      toast.success(`Scan complete — grade ${report.grade}, ${report.findings.length} finding(s)`);
      router.push(`/audits/reports/${report.id}`);
    },
    onError: (error) => toast.error(error.message),
  });

  function toggleEndpoint(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  function toggleAll(all: boolean) {
    setSelected(new Set(all ? backendEndpoints.map((endpoint) => endpoint.id) : []));
  }

  function toggleCheck(id: string) {
    setCheckIds((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));
  }

  return {
    profiles: Object.values(profiles),
    backendId,
    setBackendId: (id: string) => { setBackendId(id); setSelected(null); },
    profile,
    endpoints: backendEndpoints,
    selectedIds,
    toggleEndpoint,
    toggleAll,
    catalogue: BACKEND_CHECK_CATALOGUE,
    checkIds,
    toggleCheck,
    withAuth,
    setWithAuth,
    customTargets,
    setCustomTargets,
    invalidCustom: custom.invalid,
    authorized,
    setAuthorized,
    targets,
    canScan: authorized && targets.length > 0 && checkIds.length > 0 && !scan.isPending,
    scan: () => scan.mutate(),
    scanning: scan.isPending,
  };
}

export type BackendScanState = ReturnType<typeof useBackendScan>;
