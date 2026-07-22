import { create } from "zustand";
import { persist } from "zustand/middleware";
import { safeJSONStorage } from "./safe-storage";
import {
  moveWorkflowStep,
  reconcileWorkflowReferences,
  workflowDefinitionSchema,
  workflowReferencesAreValid,
  workflowStepSchema,
  type ApiTestWorkflowDefinition,
  type ApiTestWorkflowStep,
  type WorkflowReferenceCatalog,
} from "@/lib/testing/workflow-definitions";
import {
  migrateWorkflowPersisted,
  sanitizeWorkflowPersisted,
} from "@/lib/testing/workflow-persistence";

export type NewTestWorkflow = Omit<ApiTestWorkflowDefinition, "id" | "createdAt" | "updatedAt">;
export type TestWorkflowPatch = Partial<Omit<ApiTestWorkflowDefinition, "id" | "backendId" | "createdAt">>;
export type NewWorkflowStep = Omit<ApiTestWorkflowStep, "id">;
export type WorkflowStepPatch = Partial<Omit<ApiTestWorkflowStep, "id">>;

export type TestWorkflowsState = {
  workflows: ApiTestWorkflowDefinition[];
  addWorkflow: (input: NewTestWorkflow, catalog: WorkflowReferenceCatalog) => string | null;
  updateWorkflow: (id: string, patch: TestWorkflowPatch, catalog: WorkflowReferenceCatalog) => boolean;
  duplicateWorkflow: (id: string, catalog: WorkflowReferenceCatalog) => string | null;
  removeWorkflow: (id: string) => void;
  toggleWorkflow: (id: string, enabled?: boolean) => void;
  addStep: (workflowId: string, input: NewWorkflowStep, catalog: WorkflowReferenceCatalog) => string | null;
  updateStep: (workflowId: string, stepId: string, patch: WorkflowStepPatch, catalog: WorkflowReferenceCatalog) => boolean;
  duplicateStep: (workflowId: string, stepId: string, catalog: WorkflowReferenceCatalog) => string | null;
  removeStep: (workflowId: string, stepId: string) => void;
  moveStep: (workflowId: string, stepId: string, toIndex: number) => void;
  reconcileReferences: (catalog: WorkflowReferenceCatalog) => void;
};

function now(): string {
  return new Date().toISOString();
}

function patchWorkflow(
  workflows: ApiTestWorkflowDefinition[],
  id: string,
  update: (workflow: ApiTestWorkflowDefinition) => ApiTestWorkflowDefinition
): ApiTestWorkflowDefinition[] {
  return workflows.map((workflow) => workflow.id === id ? update(workflow) : workflow);
}

function uniqueVariableName(name: string, used: Set<string>): string {
  let candidate = `${name}_copy`;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${name}_copy${suffix}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

function cloneStep(
  step: ApiTestWorkflowStep,
  usedVariableNames?: Set<string>
): ApiTestWorkflowStep {
  return {
    ...step,
    id: crypto.randomUUID(),
    extractions: step.extractions.map((item) => ({
      ...item,
      id: crypto.randomUUID(),
      variable: usedVariableNames
        ? uniqueVariableName(item.variable, usedVariableNames)
        : item.variable,
      source: { ...item.source },
    })),
    conditions: step.conditions.map((item) => ({ ...item, id: crypto.randomUUID() })),
  };
}

export const useTestWorkflowsStore = create<TestWorkflowsState>()(
  persist(
    (set, get) => ({
      workflows: [],
      addWorkflow: (input, catalog) => {
        const timestamp = now();
        const parsed = workflowDefinitionSchema.safeParse({
          ...input,
          id: crypto.randomUUID(),
          createdAt: timestamp,
          updatedAt: timestamp,
        });
        if (!parsed.success || !workflowReferencesAreValid(parsed.data, catalog)) return null;
        set((state) => ({ workflows: [...state.workflows, parsed.data] }));
        return parsed.data.id;
      },
      updateWorkflow: (id, patch, catalog) => {
        const source = get().workflows.find((workflow) => workflow.id === id);
        if (!source) return false;
        const parsed = workflowDefinitionSchema.safeParse({
          ...source,
          ...patch,
          id,
          backendId: source.backendId,
          createdAt: source.createdAt,
          updatedAt: now(),
        });
        if (!parsed.success || !workflowReferencesAreValid(parsed.data, catalog)) return false;
        set((state) => ({
          workflows: state.workflows.map((workflow) => workflow.id === id ? parsed.data : workflow),
        }));
        return true;
      },
      duplicateWorkflow: (id, catalog) => {
        const source = get().workflows.find((workflow) => workflow.id === id);
        if (!source) return null;
        return get().addWorkflow({
          backendId: source.backendId,
          name: `${source.name} copy`,
          description: source.description,
          enabled: source.enabled,
          stopOnFailure: source.stopOnFailure,
          environmentId: source.environmentId,
          dataTableId: source.dataTableId,
          steps: source.steps.map((step) => cloneStep(step)),
        }, catalog);
      },
      removeWorkflow: (id) => set((state) => ({
        workflows: state.workflows.filter((workflow) => workflow.id !== id),
      })),
      toggleWorkflow: (id, enabled) => set((state) => ({
        workflows: patchWorkflow(state.workflows, id, (workflow) => ({
          ...workflow,
          enabled: enabled ?? !workflow.enabled,
          updatedAt: now(),
        })),
      })),
      addStep: (workflowId, input, catalog) => {
        const parsed = workflowStepSchema.safeParse({ ...input, id: crypto.randomUUID() });
        if (!parsed.success) return null;
        const workflow = get().workflows.find((item) => item.id === workflowId);
        if (!workflow) return null;
        const updated = workflowDefinitionSchema.safeParse({
          ...workflow,
          steps: [...workflow.steps, parsed.data],
          updatedAt: now(),
        });
        if (!updated.success || !workflowReferencesAreValid(updated.data, catalog)) return null;
        set((state) => ({
          workflows: state.workflows.map((item) => item.id === workflowId ? updated.data : item),
        }));
        return parsed.data.id;
      },
      updateStep: (workflowId, stepId, patch, catalog) => {
        const workflow = get().workflows.find((item) => item.id === workflowId);
        const source = workflow?.steps.find((step) => step.id === stepId);
        if (!workflow || !source) return false;
        const step = workflowStepSchema.safeParse({ ...source, ...patch, id: stepId });
        if (!step.success) return false;
        return get().updateWorkflow(workflowId, {
          steps: workflow.steps.map((item) => item.id === stepId ? step.data : item),
        }, catalog);
      },
      duplicateStep: (workflowId, stepId, catalog) => {
        const workflow = get().workflows.find((item) => item.id === workflowId);
        const source = workflow?.steps.find((step) => step.id === stepId);
        if (!workflow || !source) return null;
        const usedVariableNames = new Set(
          workflow.steps.flatMap((step) => step.extractions.map((item) => item.variable))
        );
        const duplicate = cloneStep(source, usedVariableNames);
        const index = workflow.steps.findIndex((step) => step.id === stepId);
        const steps = [...workflow.steps];
        steps.splice(index + 1, 0, duplicate);
        return get().updateWorkflow(workflowId, { steps }, catalog) ? duplicate.id : null;
      },
      removeStep: (workflowId, stepId) => {
        const workflow = get().workflows.find((item) => item.id === workflowId);
        if (!workflow) return;
        const steps = workflow.steps.filter((step) => step.id !== stepId);
        const parsed = workflowDefinitionSchema.safeParse({ ...workflow, steps, updatedAt: now() });
        if (parsed.success) {
          set((state) => ({
            workflows: state.workflows.map((item) => item.id === workflowId ? parsed.data : item),
          }));
        }
      },
      moveStep: (workflowId, stepId, toIndex) => {
        const workflow = get().workflows.find((item) => item.id === workflowId);
        if (!workflow) return;
        const steps = moveWorkflowStep(workflow.steps, stepId, toIndex);
        if (steps !== workflow.steps) {
          const parsed = workflowDefinitionSchema.safeParse({ ...workflow, steps, updatedAt: now() });
          if (parsed.success) {
            set((state) => ({
              workflows: state.workflows.map((item) => item.id === workflowId ? parsed.data : item),
            }));
          }
        }
      },
      reconcileReferences: (catalog) => set((state) => ({
        workflows: state.workflows.map((workflow) => {
          const reconciled = reconcileWorkflowReferences(workflow, catalog);
          return reconciled === workflow
            ? workflow
            : { ...reconciled, updatedAt: now() };
        }),
      })),
    }),
    {
      name: "ct-test-workflows",
      version: 1,
      storage: safeJSONStorage(),
      partialize: (state) => ({ workflows: state.workflows }),
      migrate: migrateWorkflowPersisted,
      merge: (persisted, current) => ({
        ...current,
        ...sanitizeWorkflowPersisted(persisted),
      }),
    }
  )
);
