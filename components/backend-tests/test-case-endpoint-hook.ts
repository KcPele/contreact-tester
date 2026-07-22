"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import {
  generateRecommendedCases,
  type GeneratedCaseSkip,
} from "@/lib/testing/generate-cases";

export function useTestCaseEndpoint(
  endpoint: EndpointConfig,
  hasAuthentication: boolean
) {
  const allTestCases = useApiTestsStore((state) => state.testCases);
  const testCases = useMemo(
    () => allTestCases.filter((testCase) => testCase.endpointId === endpoint.id),
    [allTestCases, endpoint.id]
  );
  const upsertGeneratedCases = useApiTestsStore((state) => state.upsertGeneratedCases);
  const [adding, setAdding] = useState(false);
  const [skipped, setSkipped] = useState<GeneratedCaseSkip[]>([]);
  const [responseTimeLimitMs, setResponseTimeLimitMs] = useState(2_000);

  function generate() {
    const result = generateRecommendedCases(endpoint, {
      hasAuthentication,
      responseTimeLimitMs,
    });
    upsertGeneratedCases(endpoint.id, result.cases);
    setSkipped(result.skipped);
    toast.success(
      `${result.cases.length} recommended ${result.cases.length === 1 ? "case" : "cases"} ready`
    );
  }

  function updateResponseTimeLimit(value: string) {
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed > 0) setResponseTimeLimitMs(parsed);
  }

  return {
    testCases,
    adding,
    setAdding,
    skipped,
    responseTimeLimitMs,
    updateResponseTimeLimit,
    generate,
  };
}
