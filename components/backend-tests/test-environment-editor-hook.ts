"use client";

import { useState } from "react";
import { apiTestEnvironmentSchema } from "@/lib/testing/data-definitions-schema";
import type {
  ApiTestEnvironment,
  EnvironmentVariable,
  SecretReference,
} from "@/lib/testing/types";
import { useTestingDataStore } from "@/lib/stores/testing-data-store";

type EnvironmentDraft = Pick<ApiTestEnvironment, "name" | "variables" | "secretReferences">;

function emptyDraft(): EnvironmentDraft {
  return { name: "", variables: [], secretReferences: [] };
}

export function useTestEnvironmentEditor(
  backendId: string,
  environment: ApiTestEnvironment | null,
  onSaved: () => void
) {
  const addEnvironment = useTestingDataStore((state) => state.addEnvironment);
  const updateEnvironment = useTestingDataStore((state) => state.updateEnvironment);
  const [draft, setDraft] = useState<EnvironmentDraft>(() => environment ? {
    name: environment.name,
    variables: environment.variables.map((item) => ({ ...item })),
    secretReferences: environment.secretReferences.map((item) => ({ ...item })),
  } : emptyDraft());
  const [errors, setErrors] = useState<string[]>([]);

  function addVariable() {
    setDraft((current) => ({
      ...current,
      variables: [...current.variables, { id: crypto.randomUUID(), name: "", value: "" }],
    }));
  }

  function updateVariable(id: string, patch: Partial<EnvironmentVariable>) {
    setDraft((current) => ({
      ...current,
      variables: current.variables.map((item) => item.id === id ? { ...item, ...patch } : item),
    }));
  }

  function removeVariable(id: string) {
    setDraft((current) => ({
      ...current,
      variables: current.variables.filter((item) => item.id !== id),
    }));
  }

  function addSecretReference() {
    setDraft((current) => ({
      ...current,
      secretReferences: [...current.secretReferences, {
        id: crypto.randomUUID(),
        name: "",
        source: "runtime",
        reference: "",
      }],
    }));
  }

  function updateSecretReference(id: string, patch: Partial<SecretReference>) {
    setDraft((current) => ({
      ...current,
      secretReferences: current.secretReferences.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  }

  function removeSecretReference(id: string) {
    setDraft((current) => ({
      ...current,
      secretReferences: current.secretReferences.filter((item) => item.id !== id),
    }));
  }

  function save() {
    const timestamp = environment?.createdAt ?? new Date().toISOString();
    const result = apiTestEnvironmentSchema.safeParse({
      ...draft,
      id: environment?.id ?? "new-environment",
      backendId,
      createdAt: timestamp,
      updatedAt: new Date().toISOString(),
    });
    if (!result.success) {
      setErrors(result.error.issues.map((issue) => issue.message));
      return;
    }
    const saved = environment
      ? updateEnvironment(environment.id, draft)
      : addEnvironment({ backendId, ...draft });
    if (!saved) {
      setErrors(["The environment could not be saved."]);
      return;
    }
    onSaved();
  }

  return {
    draft,
    setName: (name: string) => setDraft((current) => ({ ...current, name })),
    errors,
    addVariable,
    updateVariable,
    removeVariable,
    addSecretReference,
    updateSecretReference,
    removeSecretReference,
    save,
  };
}
