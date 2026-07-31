"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { defineAbilityFor } from "@/lib/auth/abilities";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useCurrentUser } from "@/lib/hooks/use-current-user";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import {
  selectConsumerContracts,
  useConsumerContractsStore,
} from "@/lib/stores/consumer-contracts-store";
import { selectTrafficSamples, useTrafficStore } from "@/lib/stores/traffic-store";
import { canDeployProvider } from "@/lib/contracts-api/consumer-contract";
import { contractFromTraffic } from "@/lib/contracts-api/traffic-recording";
import {
  checkDeprecationPolicy,
  deprecationView,
  proposeVersion,
  type Deprecation,
} from "@/lib/contracts-api/lifecycle";
import { diffApiVersions, operationKey } from "@/lib/spec-diff/spec-diff";
import { parseOpenApiText } from "@/lib/swagger/parse";
import { planOpenApiImport } from "@/lib/swagger/plan";
import { stableHash } from "@/lib/swagger/hash";
import type { SpecDiffReport } from "@/lib/spec-diff/types";

/**
 * The provider side of an API contract, for one backend.
 *
 * Everything here answers one question in different ways: if I ship this, who
 * breaks? Traffic says who is calling, consumer contracts say what they depend
 * on, the diff says what changed, and deprecations say what was promised.
 */
export function useApiContracts(backendId: string) {
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const { user: currentUser, role } = useCurrentUser();
  const allEndpoints = useEndpointsStore((state) => state.endpoints);
  const recording = useTrafficStore((state) => state.recording[backendId] ?? false);
  const setRecording = useTrafficStore((state) => state.setRecording);
  const clearTraffic = useTrafficStore((state) => state.clear);
  const trafficState = useTrafficStore((state) => state.samples);
  const contractsState = useConsumerContractsStore((state) => state.contracts);
  const deprecationsState = useConsumerContractsStore((state) => state.deprecations);
  const saveContract = useConsumerContractsStore((state) => state.saveContract);
  const removeContract = useConsumerContractsStore((state) => state.removeContract);
  const declareDeprecation = useConsumerContractsStore((state) => state.declareDeprecation);
  const withdrawDeprecation = useConsumerContractsStore((state) => state.withdrawDeprecation);

  const [consumerName, setConsumerName] = useState("");
  const [baseline, setBaseline] = useState<SpecDiffReport | undefined>(undefined);
  const [baselineName, setBaselineName] = useState<string | undefined>(undefined);
  const [baselineError, setBaselineError] = useState<string | undefined>(undefined);
  const [currentVersion, setCurrentVersion] = useState("1.0.0");

  const ability = useMemo(() => defineAbilityFor({ role }), [role]);

  const endpoints = useMemo(
    () =>
      allEndpoints.filter(
        (endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId
      ),
    [allEndpoints, backendId, defaultProfileId]
  );

  const samples = useMemo(
    () => selectTrafficSamples({ samples: trafficState } as never, backendId),
    [backendId, trafficState]
  );

  const contracts = useMemo(
    () => selectConsumerContracts({ contracts: contractsState } as never, backendId),
    [backendId, contractsState]
  );

  const deployment = useMemo(
    () => canDeployProvider({ contracts, provider: endpoints }),
    [contracts, endpoints]
  );

  const deprecations = useMemo(() => {
    const present = new Set(endpoints.map(operationKey));
    const now = new Date();
    return (deprecationsState[backendId] ?? []).map((entry) =>
      deprecationView(entry, { now, stillPresent: present.has(entry.operationKey) })
    );
  }, [backendId, deprecationsState, endpoints]);

  const versionProposal = useMemo(
    () => (baseline ? proposeVersion({ current: currentVersion, report: baseline }) : undefined),
    [baseline, currentVersion]
  );

  const policyIssues = useMemo(
    () =>
      baseline
        ? checkDeprecationPolicy({
            report: baseline,
            deprecations: deprecationsState[backendId] ?? [],
            now: new Date(),
          })
        : [],
    [backendId, baseline, deprecationsState]
  );

  /** Compares an uploaded previous spec against what is configured now. */
  async function compareAgainst(file: File): Promise<void> {
    setBaselineError(undefined);
    try {
      const text = await file.text();
      const spec = parseOpenApiText(text);
      const plan = planOpenApiImport(spec, backendId, [], { defaultProfileId });
      const previous = plan.actions.map((action) => ({ ...action.endpoint, id: action.key }));
      setBaseline(diffApiVersions({ before: previous, after: endpoints }));
      setBaselineName(file.name);
    } catch (error) {
      setBaselineError(
        error instanceof Error ? error.message : "That file could not be read as a spec."
      );
      setBaseline(undefined);
    }
  }

  function recordConsumer(): void {
    const name = consumerName.trim();
    if (name.length === 0) return;
    if (samples.length === 0) {
      toast.error("No traffic recorded yet — turn recording on and use the API.");
      return;
    }
    saveContract(
      contractFromTraffic({
        samples,
        consumerName: name,
        providerBackendId: backendId,
        now: new Date().toISOString(),
      })
    );
    setConsumerName("");
    toast.success(`Recorded what ${name} depends on, from ${samples.length} operation(s).`);
  }

  function deprecate(input: {
    operationKey: string;
    sunsetAt: string;
    reason: string;
    replacement?: string;
  }): void {
    if (!ability.can("deprecate", "Deprecation")) {
      toast.error("Only an admin can deprecate an operation.");
      return;
    }
    const deprecation: Deprecation = {
      id: `deprecation-${stableHash(`${backendId}:${input.operationKey}`)}`,
      operationKey: input.operationKey,
      deprecatedAt: new Date().toISOString(),
      sunsetAt: new Date(input.sunsetAt).toISOString(),
      reason: input.reason,
      ...(input.replacement ? { replacement: input.replacement } : {}),
      declaredBy: currentUser?.email ?? "unknown",
    };
    declareDeprecation(backendId, deprecation);
    toast.success(`${input.operationKey} is deprecated until ${input.sunsetAt}.`);
  }

  return {
    ability,
    endpoints,
    operationKeys: endpoints.map(operationKey).sort(),
    recording,
    setRecording: (enabled: boolean) => setRecording(backendId, enabled),
    clearTraffic: () => clearTraffic(backendId),
    samples,
    consumerName,
    setConsumerName,
    recordConsumer,
    contracts,
    removeContract,
    deployment,
    baseline,
    baselineName,
    baselineError,
    compareAgainst,
    currentVersion,
    setCurrentVersion,
    versionProposal,
    policyIssues,
    deprecations,
    deprecate,
    withdrawDeprecation: (id: string) => withdrawDeprecation(backendId, id),
  };
}
