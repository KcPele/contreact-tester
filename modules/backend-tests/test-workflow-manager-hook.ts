"use client";

import { useEffect, useMemo, useState } from "react";
import { useTestingCatalogsHydrated } from "@/lib/hooks/use-testing-catalogs-hydrated";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useTestingDataStore } from "@/lib/stores/testing-data-store";
import { useTestWorkflowsStore } from "@/lib/stores/test-workflows-store";
import type { ApiTestWorkflowDefinition } from "@/lib/testing/workflow-definitions";
import { useContractTestsStore } from "@/lib/stores/contract-tests-store";

export function useTestWorkflowManager(backendId: string) {
  const hydrated = useTestingCatalogsHydrated();
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const endpoints = useEndpointsStore((state) => state.endpoints);
  const allTestCases = useApiTestsStore((state) => state.testCases);
  const allEnvironments = useTestingDataStore((state) => state.environments);
  const allDataTables = useTestingDataStore((state) => state.dataTables);
  const activeEnvironmentId = useTestingDataStore(
    (state) => state.activeEnvironmentIds[backendId]
  );
  const allWorkflows = useTestWorkflowsStore((state) => state.workflows);
  const reconcileReferences = useTestWorkflowsStore((state) => state.reconcileReferences);
  const duplicate = useTestWorkflowsStore((state) => state.duplicateWorkflow);
  const remove = useTestWorkflowsStore((state) => state.removeWorkflow);
  const toggle = useTestWorkflowsStore((state) => state.toggleWorkflow);
  const [editing, setEditing] = useState<ApiTestWorkflowDefinition | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  const endpointIds = useMemo(() => new Set(
    endpoints
      .filter((endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId)
      .map((endpoint) => endpoint.id)
  ), [backendId, defaultProfileId, endpoints]);
  const testCases = useMemo(
    () => allTestCases.filter((testCase) => endpointIds.has(testCase.endpointId)),
    [allTestCases, endpointIds]
  );
  const contractTestCases = useContractTestsStore((state) => state.testCases);
  const environments = useMemo(
    () => allEnvironments.filter((item) => item.backendId === backendId),
    [allEnvironments, backendId]
  );
  const dataTables = useMemo(
    () => allDataTables.filter((item) => item.backendId === backendId),
    [allDataTables, backendId]
  );
  const workflows = useMemo(
    () => allWorkflows.filter((item) => item.backendId === backendId),
    [allWorkflows, backendId]
  );
  const catalog = useMemo(() => ({
    ready: hydrated,
    backendId,
    testCaseIds: new Set(testCases.map((item) => item.id)),
    // Contract steps resolve against their own catalogue; without this the
    // reconciler would prune every chain step as a dangling reference.
    contractTestCaseIds: new Set(contractTestCases.map((item) => item.id)),
    environmentIds: new Set(environments.map((item) => item.id)),
    dataTableIds: new Set(dataTables.map((item) => item.id)),
  }), [backendId, contractTestCases, dataTables, environments, hydrated, testCases]);

  useEffect(() => {
    reconcileReferences(catalog);
  }, [catalog, reconcileReferences]);

  function openEditor(workflow: ApiTestWorkflowDefinition | null) {
    setEditing(workflow);
    setEditorOpen(true);
  }

  return {
    workflows,
    testCases,
    environments,
    dataTables,
    activeEnvironmentId,
    catalog,
    editing,
    editorOpen,
    setEditorOpen,
    openEditor,
    duplicate: (workflowId: string) => duplicate(workflowId, catalog),
    remove,
    toggle,
  };
}
