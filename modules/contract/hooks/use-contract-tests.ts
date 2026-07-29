"use client";

import { useMemo } from "react";
import { toast } from "sonner";
import { useContractTestsStore } from "@/lib/stores/contract-tests-store";

/** Test cases belonging to one contract, plus their list actions. */
export function useContractTests(contractId: string) {
  const testCases = useContractTestsStore((s) => s.testCases);
  const toggleTestCase = useContractTestsStore((s) => s.toggleTestCase);
  const duplicateTestCase = useContractTestsStore((s) => s.duplicateTestCase);
  const removeTestCase = useContractTestsStore((s) => s.removeTestCase);

  const cases = useMemo(
    () => testCases.filter((testCase) => testCase.contractId === contractId),
    [testCases, contractId]
  );

  return {
    cases,
    toggle: toggleTestCase,
    duplicate: (id: string) => {
      const copyId = duplicateTestCase(id);
      if (copyId) toast.success("Test case duplicated.");
    },
    remove: (id: string, name: string) => {
      removeTestCase(id);
      toast.success(`Deleted “${name}”.`);
    },
  };
}
