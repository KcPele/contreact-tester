"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { arazzoToPlan, workflowToArazzo, type ArazzoImportPlan } from "@/lib/arazzo/arazzo";
import type { ApiTestWorkflowDefinition } from "@/lib/testing/workflow-definitions";

/**
 * Arazzo interchange for workflows.
 *
 * Import is a **preview, not an apply**. A step whose operation cannot be
 * matched to a known endpoint is listed rather than guessed at: a workflow that
 * silently calls the wrong endpoint is worse than one that was never imported.
 */
export function useArazzoTransfer(backendId: string) {
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const allEndpoints = useEndpointsStore((state) => state.endpoints);
  const testCases = useApiTestsStore((state) => state.testCases);
  const [plan, setPlan] = useState<ArazzoImportPlan | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);

  const endpoints = allEndpoints.filter(
    (endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId
  );

  function exportWorkflow(workflow: ApiTestWorkflowDefinition): void {
    const result = workflowToArazzo({ workflow, testCases, endpoints });
    const blob = new Blob([JSON.stringify(result.document, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${workflow.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.arazzo.json`;
    anchor.click();
    URL.revokeObjectURL(url);

    if (result.warnings.length > 0) {
      toast.warning(`Exported with ${result.warnings.length} note(s)`, {
        description: result.warnings[0],
      });
    } else {
      toast.success("Arazzo document exported");
    }
  }

  async function importDocument(file: File): Promise<void> {
    setError(undefined);
    setPlan(undefined);
    try {
      const document = JSON.parse(await file.text()) as unknown;
      const result = arazzoToPlan({ document, endpoints });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setPlan(result);
    } catch {
      setError("That file is not valid JSON.");
    }
  }

  // The file input's ref stays in the component. Returning it here made every
  // property of this object look like ref access to the hooks lint rule.
  return {
    plan,
    error,
    clear: () => setPlan(undefined),
    exportWorkflow,
    importDocument: (file: File) => void importDocument(file),
  };
}
