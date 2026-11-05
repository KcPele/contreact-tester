"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import type {
  ComprehensiveCaseSkip,
  ComprehensiveGenerationResult,
} from "@/lib/testing/comprehensive-cases";

export function useTestCaseEndpoint(
  endpoint: EndpointConfig
) {
  const allTestCases = useApiTestsStore((state) => state.testCases);
  const testCases = useMemo(
    () => allTestCases.filter((testCase) => testCase.endpointId === endpoint.id),
    [allTestCases, endpoint.id]
  );
  const upsertGeneratedCases = useApiTestsStore((state) => state.upsertGeneratedCases);
  const [adding, setAdding] = useState(false);
  const [generationOpen, setGenerationOpen] = useState(false);
  const [skipped, setSkipped] = useState<ComprehensiveCaseSkip[]>([]);
  const [open, setOpen] = useState(false);

  function applyGeneration(result: ComprehensiveGenerationResult) {
    upsertGeneratedCases(endpoint.id, result.cases);
    setSkipped(result.skipped);
    setOpen(true);
    toast.success(
      `${result.cases.length} comprehensive ${result.cases.length === 1 ? "case" : "cases"} ready`
    );
  }

  return {
    open,
    setOpen,
    testCases,
    adding,
    setAdding,
    generationOpen,
    setGenerationOpen,
    skipped,
    applyGeneration,
  };
}
