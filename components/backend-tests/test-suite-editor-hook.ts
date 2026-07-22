"use client";

import { useState } from "react";
import type { ApiTestCase, ApiTestSuite } from "@/lib/testing/types";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { moveOrderedId, toggleOrderedId } from "@/lib/testing/ordered-ids";
import { suiteDraft, suiteDraftSchema, type SuiteDraft } from "./test-suite-model";

export type SuiteEditorErrors = Partial<
  Record<"name" | "description" | "testCaseIds" | "form", string>
>;

export function useSuiteEditor({
  backendId,
  testCases,
  suite,
  onClose,
}: {
  backendId: string;
  testCases: ApiTestCase[];
  suite?: ApiTestSuite;
  onClose: () => void;
}) {
  const addSuite = useApiTestsStore((state) => state.addSuite);
  const updateSuite = useApiTestsStore((state) => state.updateSuite);
  const [draft, setDraft] = useState<SuiteDraft>(() => suiteDraft(suite));
  const [errors, setErrors] = useState<SuiteEditorErrors>({});

  function toggleCase(testCaseId: string, selected: boolean) {
    setDraft((current) => ({
      ...current,
      testCaseIds: toggleOrderedId(current.testCaseIds, testCaseId, selected),
    }));
  }

  function moveCase(testCaseId: string, offset: number) {
    setDraft((current) => {
      const index = current.testCaseIds.indexOf(testCaseId);
      return {
        ...current,
        testCaseIds: moveOrderedId(current.testCaseIds, testCaseId, index + offset),
      };
    });
  }

  function save() {
    const validIds = new Set(testCases.map((testCase) => testCase.id));
    const candidate = {
      ...draft,
      testCaseIds: draft.testCaseIds.filter((id) => validIds.has(id)),
    };
    const parsed = suiteDraftSchema.safeParse(candidate);
    if (!parsed.success) {
      const nextErrors: SuiteEditorErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (
          (field === "name" || field === "description" || field === "testCaseIds") &&
          !nextErrors[field]
        ) {
          nextErrors[field] = issue.message;
        }
      }
      if (Object.keys(nextErrors).length === 0) {
        nextErrors.form = "Check the suite fields.";
      }
      setErrors(nextErrors);
      return;
    }
    const saved = {
      ...parsed.data,
      description: parsed.data.description || undefined,
    };
    if (suite) updateSuite(suite.id, saved);
    else addSuite({ ...saved, backendId });
    onClose();
  }

  return { draft, setDraft, errors, toggleCase, moveCase, save };
}
