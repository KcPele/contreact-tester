"use client";

import { ArrowLeftRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { promoteActualToExpected } from "@/lib/testing/assertion-suggestions";
import type { AssertionResult } from "@/lib/testing/types";

/**
 * Adopts the observed value as the expectation.
 *
 * After an intentional API change the repair is always the same — retype the
 * new value into the assertion — and retyping is where the wrong value gets
 * entered. Promotion is offered only on a failed assertion, because adopting an
 * actual value that already passed changes nothing.
 */
export function AssertionPromoteButton({
  testCaseId,
  assertion,
}: {
  testCaseId: string;
  assertion: AssertionResult;
}) {
  const testCase = useApiTestsStore((state) =>
    state.testCases.find((entry) => entry.id === testCaseId)
  );
  const updateTestCase = useApiTestsStore((state) => state.updateTestCase);
  const source = testCase?.assertions.find((entry) => entry.id === assertion.assertionId);
  if (assertion.passed || !testCase || !source || assertion.actual === undefined) return null;

  const promote = () => {
    const promoted = promoteActualToExpected(source, assertion.actual);
    if (!promoted.ok) {
      toast.error(promoted.reason);
      return;
    }
    if (!promoted.changed) {
      toast.info("The expectation already matches the observed value.");
      return;
    }
    updateTestCase(testCase.id, {
      assertions: testCase.assertions.map((entry) =>
        entry.id === source.id ? promoted.assertion : entry
      ),
    });
    toast.success(`“${promoted.assertion.label}” now expects the observed value`);
  };

  return (
    <Button type="button" variant="ghost" size="xs" onClick={promote}>
      <ArrowLeftRight data-icon="inline-start" /> Use actual
    </Button>
  );
}
