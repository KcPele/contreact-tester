"use client";

import { useState } from "react";
import { useTestingDataStore } from "@/lib/stores/testing-data-store";
import type { ApiTestEnvironment } from "@/lib/testing/types";

export function useTestEnvironmentManager(backendId: string) {
  const environments = useTestingDataStore((state) =>
    state.environments.filter((item) => item.backendId === backendId)
  );
  const activeId = useTestingDataStore((state) => state.activeEnvironmentIds[backendId]);
  const setActiveEnvironment = useTestingDataStore((state) => state.setActiveEnvironment);
  const duplicateEnvironment = useTestingDataStore((state) => state.duplicateEnvironment);
  const removeEnvironment = useTestingDataStore((state) => state.removeEnvironment);
  const [editing, setEditing] = useState<ApiTestEnvironment | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  function openEditor(environment: ApiTestEnvironment | null) {
    setEditing(environment);
    setEditorOpen(true);
  }

  return {
    environments,
    activeId,
    editing,
    editorOpen,
    setEditorOpen,
    openEditor,
    setActive: (environmentId: string) => setActiveEnvironment(backendId, environmentId),
    duplicate: duplicateEnvironment,
    remove: removeEnvironment,
  };
}
