"use client";

import { useState } from "react";
import type { ApiTestSuite } from "@/lib/testing/types";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";

type PendingAction = "duplicate" | "delete" | null;

export function useSuiteCard(suite: ApiTestSuite) {
  const duplicateSuite = useApiTestsStore((state) => state.duplicateSuite);
  const removeSuite = useApiTestsStore((state) => state.removeSuite);
  const toggleStopOnFailure = useApiTestsStore(
    (state) => state.toggleSuiteStopOnFailure
  );
  const [editing, setEditing] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);

  function confirmAction() {
    if (pendingAction === "duplicate") duplicateSuite(suite.id);
    if (pendingAction === "delete") removeSuite(suite.id);
    setPendingAction(null);
  }

  return {
    editing,
    setEditing,
    pendingAction,
    setPendingAction,
    confirmAction,
    toggleStopOnFailure: (enabled: boolean) => toggleStopOnFailure(suite.id, enabled),
  };
}
