import {
  workflowDefinitionSchema,
  type ApiTestWorkflowDefinition,
} from "./workflow-definitions";

export type WorkflowPersistedState = {
  workflows: ApiTestWorkflowDefinition[];
};

const fallbackTimestamp = "1970-01-01T00:00:00.000Z";

function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function normalizeLegacyWorkflow(input: unknown): unknown {
  if (!input || typeof input !== "object") return input;
  const workflow = input as Record<string, unknown>;
  const steps = Array.isArray(workflow.steps)
    ? uniqueById(workflow.steps.filter((step): step is { id: string } =>
        Boolean(step && typeof step === "object" && typeof (step as { id?: unknown }).id === "string")
      )).map((step) => ({
        phase: "test",
        enabled: true,
        safeAfterCancellation: false,
        extractions: [],
        conditions: [],
        ...step,
      }))
    : [];
  return {
    enabled: true,
    stopOnFailure: false,
    createdAt: fallbackTimestamp,
    updatedAt: fallbackTimestamp,
    ...workflow,
    steps,
  };
}

export function sanitizeWorkflowPersisted(input: unknown): WorkflowPersistedState {
  const source = input && typeof input === "object"
    ? input as Record<string, unknown>
    : {};
  const workflows = Array.isArray(source.workflows)
    ? uniqueById(source.workflows.flatMap((item) => {
        const parsed = workflowDefinitionSchema.safeParse(normalizeLegacyWorkflow(item));
        return parsed.success ? [parsed.data] : [];
      }))
    : [];
  return { workflows };
}

export function migrateWorkflowPersisted(
  persisted: unknown
): WorkflowPersistedState {
  return sanitizeWorkflowPersisted(persisted);
}
