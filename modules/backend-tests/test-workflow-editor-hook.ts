"use client";

import { useState } from "react";
import type { ApiTestCase, ApiTestDataTable, ApiTestEnvironment } from "@/lib/testing/types";
import {
  moveWorkflowStep,
  workflowCollisionErrors,
  workflowDefinitionSchema,
  type ApiTestWorkflowDefinition,
  type ApiTestWorkflowStep,
  type WorkflowReferenceCatalog,
} from "@/lib/testing/workflow-definitions";
import type { ResponseExtraction } from "@/lib/testing/extraction";
import type { WorkflowCondition } from "@/lib/testing/workflow-conditions";
import { useTestWorkflowsStore, type NewTestWorkflow } from "@/lib/stores/test-workflows-store";
import { useContractTestsStore } from "@/lib/stores/contract-tests-store";

type EditorDraft = NewTestWorkflow;

function initialDraft(
  backendId: string,
  workflow: ApiTestWorkflowDefinition | null,
  environmentId?: string
): EditorDraft {
  if (workflow) {
    return {
      backendId,
      name: workflow.name,
      description: workflow.description,
      enabled: workflow.enabled,
      stopOnFailure: workflow.stopOnFailure,
      environmentId: workflow.environmentId,
      dataTableId: workflow.dataTableId,
      steps: structuredClone(workflow.steps),
    };
  }
  return {
    backendId,
    name: "",
    enabled: true,
    stopOnFailure: true,
    environmentId,
    steps: [],
  };
}

export function useTestWorkflowEditor({
  backendId,
  workflow,
  testCases,
  environments,
  dataTables,
  activeEnvironmentId,
  catalog,
  onSaved,
}: {
  backendId: string;
  workflow: ApiTestWorkflowDefinition | null;
  testCases: ApiTestCase[];
  environments: ApiTestEnvironment[];
  dataTables: ApiTestDataTable[];
  activeEnvironmentId?: string;
  catalog: WorkflowReferenceCatalog;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<EditorDraft>(() =>
    initialDraft(backendId, workflow)
  );
  const [errors, setErrors] = useState<string[]>([]);
  const addWorkflow = useTestWorkflowsStore((state) => state.addWorkflow);
  const updateWorkflow = useTestWorkflowsStore((state) => state.updateWorkflow);
  const contractTestCases = useContractTestsStore((state) => state.testCases);

  function setField<K extends keyof EditorDraft>(key: K, value: EditorDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function addStep(testCaseId?: string) {
    const selectedId = testCaseId ?? testCases[0]?.id;
    if (!selectedId) return;
    setDraft((current) => ({
      ...current,
      steps: [...current.steps, {
        id: crypto.randomUUID(),
        testCaseId: selectedId,
        phase: "test",
        enabled: true,
        safeAfterCancellation: false,
        extractions: [],
        conditions: [],
      }],
    }));
  }

  /** Adds a chain step. Contract cases live in their own store and catalogue. */
  function addContractStep(contractTestCaseId?: string) {
    const selected = contractTestCaseId
      ? contractTestCases.find((item) => item.id === contractTestCaseId)
      : contractTestCases[0];
    if (!selected) return;
    setDraft((current) => ({
      ...current,
      steps: [...current.steps, {
        id: crypto.randomUUID(),
        testCaseId: selected.id,
        kind: "contract",
        contractId: selected.contractId,
        phase: "test",
        enabled: true,
        safeAfterCancellation: false,
        extractions: [],
        contractExtractions: [],
        conditions: [],
      }],
    }));
  }

  /** Turns a step into a bounded poll, or back into a plain request. */
  function togglePoll(stepId: string, enabled: boolean) {
    updateStep(stepId, enabled
      ? { kind: "poll", poll: { timeoutMs: 30_000, intervalMs: 1_000 } }
      : { kind: "http", poll: undefined });
  }

  function updateStep(stepId: string, patch: Partial<ApiTestWorkflowStep>) {
    setDraft((current) => ({
      ...current,
      steps: current.steps.map((step) => step.id === stepId
        ? {
            ...step,
            ...patch,
            safeAfterCancellation: patch.phase && patch.phase !== "teardown"
              ? false
              : patch.safeAfterCancellation ?? step.safeAfterCancellation,
          }
        : step),
    }));
  }

  function removeStep(stepId: string) {
    setDraft((current) => ({
      ...current,
      steps: current.steps.filter((step) => step.id !== stepId),
    }));
  }

  function moveStep(stepId: string, direction: -1 | 1) {
    setDraft((current) => {
      const index = current.steps.findIndex((step) => step.id === stepId);
      if (index === -1) return current;
      const candidates = current.steps
        .map((step, stepIndex) => ({ step, stepIndex }))
        .filter(({ step }) => step.phase === current.steps[index].phase);
      const phaseIndex = candidates.findIndex(({ step }) => step.id === stepId);
      const target = candidates[phaseIndex + direction]?.stepIndex;
      if (target === undefined) return current;
      return { ...current, steps: moveWorkflowStep(current.steps, stepId, target) };
    });
  }

  function updateExtractions(stepId: string, extractions: ResponseExtraction[]) {
    updateStep(stepId, { extractions });
  }

  function updateConditions(stepId: string, conditions: WorkflowCondition[]) {
    updateStep(stepId, { conditions });
  }

  function save() {
    const timestamp = workflow?.createdAt ?? new Date().toISOString();
    const parsed = workflowDefinitionSchema.safeParse({
      ...draft,
      id: workflow?.id ?? "new-workflow",
      createdAt: timestamp,
      updatedAt: new Date().toISOString(),
    });
    const messages = parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
    if (!catalog.ready) messages.push("Testing definitions are still loading");
    const validTestCaseIds = new Set(testCases.map((item) => item.id));
    const validContractCaseIds = new Set(contractTestCases.map((item) => item.id));
    const unresolved = draft.steps.some((step) => step.kind === "contract"
      ? !validContractCaseIds.has(step.testCaseId)
      : !validTestCaseIds.has(step.testCaseId));
    if (unresolved) {
      messages.push("Every workflow step must reference an existing test case");
    }
    const effectiveEnvironmentId = draft.environmentId ?? activeEnvironmentId;
    const environment = environments.find((item) => item.id === effectiveEnvironmentId);
    const table = dataTables.find((item) => item.id === draft.dataTableId);
    if (draft.environmentId && !environment) messages.push("Selected environment is unavailable");
    if (draft.dataTableId && !table) messages.push("Selected data table is unavailable");
    const reservedNames = new Set([
      ...(environment?.variables.map((item) => item.name) ?? []),
      ...(environment?.secretReferences.map((item) => item.name) ?? []),
      ...(table?.columns ?? []),
    ]);
    if (parsed.success) messages.push(...workflowCollisionErrors(parsed.data, reservedNames));
    if (messages.length > 0) {
      setErrors([...new Set(messages)]);
      return;
    }
    const saved = workflow
      ? updateWorkflow(workflow.id, draft, catalog)
      : addWorkflow(draft, catalog);
    if (!saved) {
      setErrors(["The workflow could not be saved"]);
      return;
    }
    onSaved();
  }

  return {
    draft,
    errors,
    setField,
    addStep,
    addContractStep,
    togglePoll,
    contractTestCases,
    updateStep,
    removeStep,
    moveStep,
    updateExtractions,
    updateConditions,
    save,
  };
}
