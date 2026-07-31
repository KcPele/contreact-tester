"use client";

import { useState } from "react";
import type { ApiTestCase } from "@/lib/testing/types";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";

export function useTestCaseCard(testCase: ApiTestCase) {
  const toggleTestCase = useApiTestsStore((state) => state.toggleTestCase);
  const duplicateTestCase = useApiTestsStore((state) => state.duplicateTestCase);
  const removeTestCase = useApiTestsStore((state) => state.removeTestCase);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const enabledAssertions = testCase.assertions.filter(
    (assertion) => assertion.enabled
  ).length;

  return {
    editing,
    setEditing,
    confirmDelete,
    setConfirmDelete,
    suggesting,
    setSuggesting,
    enabledAssertions,
    toggle: (enabled: boolean) => toggleTestCase(testCase.id, enabled),
    duplicate: () => duplicateTestCase(testCase.id),
    remove: () => removeTestCase(testCase.id),
  };
}
