"use client";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { serializeTestingProjectManifest } from "@/lib/testing/project-manifest";
import type {
  ManifestValidationError,
  TestingProjectConflictPolicy,
  TestingProjectImportPreview,
  TestingProjectManifest,
} from "@/lib/testing/project-manifest";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { useContractTestsStore } from "@/lib/stores/contract-tests-store";
import { selectQuarantine, useQuarantineStore } from "@/lib/stores/quarantine-store";
import { selectGateAssertions, useGatePolicyStore } from "@/lib/stores/gate-policy-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useTestingDataStore } from "@/lib/stores/testing-data-store";
import { useTestWorkflowsStore } from "@/lib/stores/test-workflows-store";
import {
  applyBackendTestingProjectImport,
  exportBackendTestingProject,
  planBackendTestingProjectImport,
  selectBackendTestingProject,
  type TestingProjectStoreCollections,
  type TestingProjectStoreSnapshot,
} from "./project-manifest-adapter";

const MAX_IMPORT_FILE_BYTES = 5_242_880;

function safeFilename(name: string): string {
  return name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-").replaceAll(/(^-|-$)/g, "") || "backend";
}

function downloadJson(contents: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function commitImportedCollections(
  backendId: string,
  collections: TestingProjectStoreCollections
): void {
  useEndpointsStore.setState({ endpoints: collections.endpoints });
  useApiTestsStore.setState({
    testCases: collections.testCases,
    suites: collections.suites,
  });
  useTestWorkflowsStore.setState({ workflows: collections.workflows });
  useTestingDataStore.setState((state) => {
    const activeEnvironmentIds = { ...state.activeEnvironmentIds };
    const backendEnvironments = collections.environments.filter(
      (environment) => environment.backendId === backendId
    );
    if (!backendEnvironments.some(
      (environment) => environment.id === activeEnvironmentIds[backendId]
    )) {
      if (backendEnvironments[0]) {
        activeEnvironmentIds[backendId] = backendEnvironments[0].id;
      } else {
        delete activeEnvironmentIds[backendId];
      }
    }
    return {
      environments: collections.environments,
      dataTables: collections.dataTables,
      activeEnvironmentIds,
    };
  });
}

export function useProjectManifestTransfer(backendId: string) {
  const profile = useAuthStore((state) => state.profiles[backendId]);
  const defaultBackendId = useAuthStore((state) => state.defaultProfileId);
  const endpoints = useEndpointsStore((state) => state.endpoints);
  const testCases = useApiTestsStore((state) => state.testCases);
  const suites = useApiTestsStore((state) => state.suites);
  const workflows = useTestWorkflowsStore((state) => state.workflows);
  const environments = useTestingDataStore((state) => state.environments);
  const dataTables = useTestingDataStore((state) => state.dataTables);
  const contracts = useContractsStore((state) => state.contracts);
  const contractTestCases = useContractTestsStore((state) => state.testCases);
  const contractSuites = useContractTestsStore((state) => state.suites);
  const quarantine = useQuarantineStore((state) => selectQuarantine(state, backendId));
  const aggregateAssertions = useGatePolicyStore((state) => selectGateAssertions(state, backendId));
  const [conflictPolicy, setConflictPolicy] = useState<TestingProjectConflictPolicy>("skip");
  const [manifestText, setManifestText] = useState<string | null>(null);
  const [filename, setFilename] = useState<string | null>(null);
  const [preview, setPreview] = useState<TestingProjectImportPreview | null>(null);
  const [errors, setErrors] = useState<ManifestValidationError[]>([]);
  const [busy, setBusy] = useState(false);
  const requestSequence = useRef(0);

  const source = useMemo<TestingProjectStoreSnapshot>(() => ({
    backend: { id: backendId, name: profile?.name ?? "Testing backend" },
    contracts,
    contractTestCases,
    contractSuites,
    quarantine,
    aggregateAssertions,
    defaultBackendId,
    endpoints,
    testCases,
    suites,
    workflows,
    environments,
    dataTables,
  }), [
    backendId,
    contracts,
    contractTestCases,
    contractSuites,
    quarantine,
    aggregateAssertions,
    dataTables,
    defaultBackendId,
    endpoints,
    environments,
    profile?.name,
    suites,
    testCases,
    workflows,
  ]);

  const exportCounts = useMemo(() => {
    const selected = selectBackendTestingProject(source);
    return {
      endpoints: selected.endpoints.length,
      testCases: selected.testCases.length,
      suites: selected.suites.length,
      workflows: selected.workflows.length,
      environments: selected.environments.length,
      dataTables: selected.dataTables.length,
    };
  }, [source]);

  async function plan(text: string, policy: TestingProjectConflictPolicy): Promise<void> {
    const sequence = ++requestSequence.current;
    setBusy(true);
    const result = await planBackendTestingProjectImport(source, text, policy);
    if (sequence !== requestSequence.current) return;
    setBusy(false);
    if (result.ok) {
      setPreview(result.value);
      setErrors([]);
    } else {
      setPreview(null);
      setErrors(result.errors);
    }
  }

  async function loadFile(file: File): Promise<void> {
    setFilename(file.name);
    setPreview(null);
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setManifestText(null);
      setErrors([{ path: "manifest", message: "File exceeds the 5 MiB import limit" }]);
      return;
    }
    try {
      const text = await file.text();
      setManifestText(text);
      await plan(text, conflictPolicy);
    } catch {
      setManifestText(null);
      setErrors([{ path: "manifest", message: "File could not be read" }]);
    }
  }

  function changeConflictPolicy(policy: TestingProjectConflictPolicy): void {
    setConflictPolicy(policy);
    if (manifestText) void plan(manifestText, policy);
  }

  async function exportProject(): Promise<void> {
    setBusy(true);
    const generatedAt = new Date().toISOString();
    const result = await exportBackendTestingProject(source, generatedAt);
    setBusy(false);
    if (!result.ok) {
      setErrors(result.errors);
      toast.error("Testing project could not be exported");
      return;
    }
    downloadJson(
      serializeTestingProjectManifest(result.value),
      `${safeFilename(source.backend.name)}-testing-project.json`
    );
    toast.success("Portable testing project exported");
  }

  /**
   * The same manifest an export produces, without downloading it. AI analysis
   * reads the portable form precisely because of what it excludes.
   */
  async function buildManifest(): Promise<TestingProjectManifest> {
    const result = await exportBackendTestingProject(source, new Date().toISOString());
    if (!result.ok) {
      throw new Error(
        result.errors[0]?.message ?? "This backend's testing project could not be prepared."
      );
    }
    return result.value;
  }

  async function applyImport(): Promise<boolean> {
    if (!manifestText || !preview) return false;
    const sequence = ++requestSequence.current;
    setBusy(true);
    const result = await applyBackendTestingProjectImport(
      source,
      manifestText,
      conflictPolicy
    );
    if (sequence !== requestSequence.current) return false;
    setBusy(false);
    if (!result.ok) {
      setPreview(null);
      setErrors(result.errors);
      toast.error("Testing project import was not applied");
      return false;
    }
    commitImportedCollections(backendId, result.value);
    toast.success("Testing project imported");
    return true;
  }

  function resetImport(): void {
    requestSequence.current += 1;
    setManifestText(null);
    setFilename(null);
    setPreview(null);
    setErrors([]);
    setConflictPolicy("skip");
    setBusy(false);
  }

  return {
    applyImport,
    busy,
    changeConflictPolicy,
    conflictPolicy,
    errors,
    exportCounts,
    exportProject,
    buildManifest,
    filename,
    loadFile,
    preview,
    resetImport,
  };
}
