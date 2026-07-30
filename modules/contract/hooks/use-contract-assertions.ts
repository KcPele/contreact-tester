"use client";

import { toast } from "sonner";
import { useContractTestsStore } from "@/lib/stores/contract-tests-store";
import type {
  ContractAssertion,
  ContractTestCase,
} from "@/lib/testing/contract-types";

/** Assertion list operations for one contract test case. */
export function useContractAssertions(testCase: ContractTestCase) {
  const updateTestCase = useContractTestsStore((s) => s.updateTestCase);

  const replace = (assertions: ContractAssertion[]) =>
    updateTestCase(testCase.id, { assertions });

  return {
    add: (assertion: ContractAssertion) => {
      replace([...testCase.assertions, assertion]);
      toast.success("Assertion added.");
    },
    update: (id: string, assertion: ContractAssertion) => {
      replace(
        testCase.assertions.map((existing) =>
          existing.id === id ? { ...assertion, id } : existing
        )
      );
      toast.success("Assertion updated.");
    },
    toggle: (id: string, enabled: boolean) => {
      replace(
        testCase.assertions.map((existing) =>
          existing.id === id ? { ...existing, enabled } : existing
        )
      );
    },
    remove: (id: string) => {
      replace(testCase.assertions.filter((existing) => existing.id !== id));
      toast.success("Assertion removed.");
    },
  };
}
