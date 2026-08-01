"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { selectRunsForBackend, useTestRunsStore } from "@/lib/stores/test-runs-store";
import { runApiSecurityChecks } from "@/lib/testing/security/api-checks";
import {
  evaluatePersonaMatrix,
  observationFrom,
  type PersonaMatrix,
} from "@/lib/testing/security/personas";
import {
  evaluateSecurityGate,
  ingestFindings,
  mergeFindings,
  triageFinding,
  type FindingStatus,
  type SecurityFinding,
} from "@/lib/testing/security/finding-ingestion";
import { useSecurityStore } from "@/lib/stores/security-store";
import { useCurrentUser } from "@/lib/hooks/use-current-user";

/**
 * The three security surfaces, over evidence this browser already has.
 *
 * Nothing here sends a request. The checks read documentation and past runs,
 * the persona matrix reads runs tagged with the identity that produced them,
 * and findings are imported from tools that read source. An active scanner
 * would need a decision nobody has made yet.
 */
export function useSecurity(backendId: string) {
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const allEndpoints = useEndpointsStore((state) => state.endpoints);
  const allCases = useApiTestsStore((state) => state.testCases);
  const allRuns = useTestRunsStore((state) => state.runs);
  const { user } = useCurrentUser();
  const findings = useSecurityStore((state) => state.findings);
  const matrices = useSecurityStore((state) => state.matrices);
  const saveFindings = useSecurityStore((state) => state.saveFindings);
  const updateFinding = useSecurityStore((state) => state.updateFinding);
  const [importError, setImportError] = useState<string | undefined>(undefined);

  const endpoints = useMemo(
    () =>
      allEndpoints.filter(
        (endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId
      ),
    [allEndpoints, backendId, defaultProfileId]
  );

  const runs = useMemo(() => selectRunsForBackend(allRuns, backendId), [allRuns, backendId]);

  const cases = useMemo(() => {
    const ids = new Set(endpoints.map((endpoint) => endpoint.id));
    return allCases.filter((testCase) => ids.has(testCase.endpointId));
  }, [allCases, endpoints]);

  const apiChecks = useMemo(
    () => runApiSecurityChecks({ endpoints, runs }),
    [endpoints, runs]
  );

  const matrix: PersonaMatrix = useMemo(
    () =>
      matrices[backendId] ?? {
        personas: [],
        rules: [],
        defaultExpectation: "denied",
      },
    [backendId, matrices]
  );

  /**
   * Observations come from runs whose name records the persona. Deriving them
   * rather than storing them means the matrix always reflects the runs that
   * actually exist, and a deleted run cannot leave a stale "pass" behind.
   */
  const personaReport = useMemo(() => {
    const observations = runs.flatMap((run) => {
      const persona = matrix.personas.find((entry) =>
        run.name.toLowerCase().includes(entry.name.toLowerCase())
      );
      if (!persona) return [];
      return run.results.map((result) => observationFrom(persona.id, result));
    });
    return evaluatePersonaMatrix({ matrix, cases, observations });
  }, [cases, matrix, runs]);

  // Memoised so the empty-array fallback is not a new value on every render,
  // which would make the gate recompute continuously.
  const backendFindings = useMemo(
    () => findings[backendId] ?? [],
    [backendId, findings]
  );
  const gate = useMemo(
    () => evaluateSecurityGate({ findings: backendFindings }),
    [backendFindings]
  );

  async function importScan(file: File): Promise<void> {
    setImportError(undefined);
    try {
      const outcome = ingestFindings({ document: JSON.parse(await file.text()) as unknown });
      if (!outcome.ok) {
        setImportError(outcome.error);
        return;
      }
      const merged = mergeFindings({
        existing: backendFindings,
        incoming: outcome.findings,
        now: new Date().toISOString(),
      });
      saveFindings(backendId, merged.findings);
      toast.success(
        `${merged.added} new · ${merged.unchanged} still open · ${merged.resolved} resolved`
      );
    } catch {
      setImportError("That file is not valid JSON.");
    }
  }

  function triage(finding: SecurityFinding, status: FindingStatus, justification?: string) {
    const result = triageFinding(finding, {
      status,
      ...(justification ? { justification } : {}),
      triagedBy: user?.email ?? "unknown",
    });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    updateFinding(backendId, result.finding);
  }

  return {
    endpoints,
    apiChecks,
    matrix,
    personaReport,
    findings: backendFindings,
    gate,
    importScan: (file: File) => void importScan(file),
    importError,
    triage,
  };
}
