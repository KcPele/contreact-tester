"use client";

import { useState } from "react";
import type { ApiTestCase } from "@/lib/testing/types";
import type { DeclarativeApiAssertion } from "@/lib/testing/types";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import {
  caseSchema,
  initialValue,
  normalizedAssertions,
  type EditableAssertion,
  type EditableCase,
} from "./test-case-editor-model";

export function useTestCaseEditor({
  endpointId,
  testCase,
  onClose,
}: {
  endpointId: string;
  testCase?: ApiTestCase;
  onClose: () => void;
}) {
  const addTestCase = useApiTestsStore((state) => state.addTestCase);
  const updateTestCase = useApiTestsStore((state) => state.updateTestCase);
  const [draft, setDraft] = useState<EditableCase>(() => initialValue(testCase));
  const [error, setError] = useState<string | null>(null);

  function save() {
    const parsed = caseSchema.safeParse(draft);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the test case fields.");
      return;
    }
    const saved = {
      ...draft,
      name: parsed.data.name,
      description: parsed.data.description || undefined,
      assertions: normalizedAssertions(draft.assertions),
    };
    if (testCase) updateTestCase(testCase.id, saved);
    else addTestCase({ ...saved, endpointId, source: "manual" });
    onClose();
  }

  function updateAssertion(index: number, assertion: EditableAssertion) {
    setDraft((current) => ({
      ...current,
      assertions: current.assertions.map((item, itemIndex) =>
        itemIndex === index ? assertion : item
      ),
    }));
  }

  function removeAssertion(index: number) {
    setDraft((current) => ({
      ...current,
      assertions: current.assertions.filter((_, itemIndex) => itemIndex !== index),
    }));
  }

  function addTemplateAssertions(assertions: readonly DeclarativeApiAssertion[]) {
    setDraft((current) => {
      const incoming = new Map(assertions.map((assertion) => [assertion.id, assertion]));
      const existing = current.assertions.map((assertion) => {
        const replacement = incoming.get(assertion.id);
        if (!replacement) return assertion;
        incoming.delete(assertion.id);
        return replacement as EditableAssertion;
      });
      return {
        ...current,
        assertions: [
          ...existing,
          ...[...incoming.values()].map((assertion) => assertion as EditableAssertion),
        ],
      };
    });
    setError(null);
  }

  return {
    draft,
    setDraft,
    error,
    save,
    updateAssertion,
    removeAssertion,
    addTemplateAssertions,
  };
}
