"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import type { ApiTestCase } from "@/lib/testing/types";
import { toggleOrderedId } from "@/lib/testing/ordered-ids";
import {
  planBulkGeneration,
  type BulkGenerationPlan,
} from "@/lib/testing/bulk-cases";

export function useSuiteBulkActions({
  endpoints,
  testCases,
  hasAuthentication,
}: {
  endpoints: EndpointConfig[];
  testCases: ApiTestCase[];
  hasAuthentication: boolean;
}) {
  const upsertGeneratedCases = useApiTestsStore((state) => state.upsertGeneratedCases);
  const setTestCasesEnabled = useApiTestsStore((state) => state.setTestCasesEnabled);
  const [endpointSelection, setEndpointSelection] = useState<string[] | null>(null);
  const [caseSelection, setCaseSelection] = useState<string[]>([]);
  const [result, setResult] = useState<BulkGenerationPlan | null>(null);
  const endpointIds = new Set(endpoints.map((endpoint) => endpoint.id));
  const caseIds = new Set(testCases.map((testCase) => testCase.id));
  const selectedEndpointIds = (endpointSelection ?? [...endpointIds]).filter((id) =>
    endpointIds.has(id)
  );
  const selectedCaseIds = caseSelection.filter((id) => caseIds.has(id));

  function generateSelected() {
    const plan = planBulkGeneration({
      endpoints,
      existingCases: testCases,
      selectedEndpointIds,
      hasAuthentication,
    });
    for (const endpoint of plan.endpoints) {
      upsertGeneratedCases(endpoint.endpointId, endpoint.cases);
    }
    setResult(plan);
    toast.success(
      `${plan.summary.generated} generated, ${plan.summary.alreadyExisting} already existed`
    );
  }

  function setSelectedCasesEnabled(enabled: boolean) {
    setTestCasesEnabled(selectedCaseIds, enabled);
    toast.success(`${enabled ? "Enabled" : "Disabled"} ${selectedCaseIds.length} test cases`);
  }

  return {
    selectedEndpointIds,
    selectedCaseIds,
    result,
    toggleEndpoint: (id: string, selected: boolean) =>
      setEndpointSelection(toggleOrderedId(selectedEndpointIds, id, selected)),
    selectAllEndpoints: () => setEndpointSelection([...endpointIds]),
    clearEndpoints: () => setEndpointSelection([]),
    toggleCase: (id: string, selected: boolean) =>
      setCaseSelection(toggleOrderedId(selectedCaseIds, id, selected)),
    selectAllCases: () => setCaseSelection([...caseIds]),
    clearCases: () => setCaseSelection([]),
    generateSelected,
    setSelectedCasesEnabled,
  };
}
