import { z } from "zod";
import { parseBodyPathSegments } from "./body-path";
import type { ResponseExtraction } from "./extraction";
import type { ContractExtraction } from "./contract-extraction";
import type { WorkflowPhase } from "./types";
import { workflowConditionSchema, type WorkflowCondition } from "./workflow-conditions";

const idSchema = z.string().min(1).max(160);
const timestampSchema = z.string().datetime();
const variableSchema = z.string().trim().min(1).max(100).regex(
  /^[A-Za-z_][\w.-]*$/,
  "Use a valid runtime variable name"
).refine(
  (name) => !["__proto__", "prototype", "constructor"].includes(name),
  "Runtime variable name is unsafe"
);
const extractionValueTypeSchema = z.enum([
  "string",
  "number",
  "integer",
  "boolean",
  "object",
  "array",
  "null",
]);
const unsafeSegments = new Set(["__proto__", "prototype", "constructor"]);

const bodyExtractionSchema = z.object({
  id: idSchema,
  variable: variableSchema,
  source: z.object({
    kind: z.literal("body"),
    path: z.string().trim().min(1).max(500).refine((path) => {
      const segments = parseBodyPathSegments(path);
      return segments !== undefined && !segments.some((segment) => unsafeSegments.has(segment));
    }, "Body path is invalid or unsafe"),
  }),
  valueType: extractionValueTypeSchema.optional(),
  secret: z.boolean().optional(),
});
const headerExtractionSchema = z.object({
  id: idSchema,
  variable: variableSchema,
  source: z.object({
    kind: z.literal("header"),
    name: z.string().trim().min(1).max(200),
  }),
  valueType: z.literal("string").optional(),
  secret: z.boolean().optional(),
});

export const responseExtractionDefinitionSchema = z.union([
  bodyExtractionSchema,
  headerExtractionSchema,
]);

// Zod discriminates nested source objects less directly, so this boundary
// selects the matching contract schema before parsing.
export function parseResponseExtraction(input: unknown) {
  return responseExtractionDefinitionSchema.safeParse(input);
}

/**
 * `testCaseId` names the referenced case in every kind; `kind` decides which
 * catalogue it is looked up in. Absent `kind` means "http", so every workflow
 * saved before hybrid steps existed keeps working unchanged.
 */
export type ApiTestWorkflowStep = {
  id: string;
  testCaseId: string;
  phase: WorkflowPhase;
  enabled: boolean;
  safeAfterCancellation: boolean;
  extractions: ResponseExtraction[];
  conditions: WorkflowCondition[];
  kind?: "http" | "contract" | "poll";
  /** Contract steps only — which registered contract the case belongs to. */
  contractId?: string;
  /** Contract steps only. */
  contractExtractions?: ContractExtraction[];
  /** Poll steps only. */
  poll?: { timeoutMs: number; intervalMs: number };
};

export type ApiTestWorkflowDefinition = {
  id: string;
  backendId: string;
  name: string;
  description?: string;
  enabled: boolean;
  stopOnFailure: boolean;
  environmentId?: string;
  dataTableId?: string;
  steps: ApiTestWorkflowStep[];
  createdAt: string;
  updatedAt: string;
};

const extractionSchema = z.union([bodyExtractionSchema, headerExtractionSchema]);
const contractExtractionSchema = z.object({
  id: idSchema,
  variable: z.string().trim().min(1).max(80),
  secret: z.boolean().optional(),
  source: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("contract-return"), path: z.string().trim().max(120).optional() }),
    z.object({
      kind: z.literal("contract-event"),
      name: z.string().trim().min(1).max(120),
      arg: z.string().trim().min(1).max(120),
      occurrence: z.number().int().min(0).max(100).optional(),
    }),
    z.object({
      kind: z.literal("contract-receipt"),
      field: z.enum(["status", "gasUsed", "confirmations"]),
    }),
  ]),
}) as z.ZodType<ContractExtraction>;

export const workflowStepSchema: z.ZodType<ApiTestWorkflowStep> = z.object({
  id: idSchema,
  testCaseId: idSchema,
  phase: z.enum(["setup", "test", "teardown"]),
  enabled: z.boolean(),
  safeAfterCancellation: z.boolean(),
  extractions: z.array(extractionSchema).max(50),
  conditions: z.array(workflowConditionSchema).max(20),
  kind: z.enum(["http", "contract", "poll"]).optional(),
  contractId: idSchema.optional(),
  contractExtractions: z.array(contractExtractionSchema).max(50).optional(),
  poll: z.object({
    timeoutMs: z.number().int().min(100).max(600_000),
    intervalMs: z.number().int().min(50).max(60_000),
  }).optional(),
}).check((context) => {
  const value = context.value;
  if (value.kind === "contract" && !value.contractId) {
    context.issues.push({
      code: "custom",
      path: ["contractId"],
      message: "A contract step must name its contract",
      input: value,
    });
  }
  if (value.kind === "poll" && !value.poll) {
    context.issues.push({
      code: "custom",
      path: ["poll"],
      message: "A poll step must set a timeout and interval",
      input: value,
    });
  }
}).check((context) => {
  const step = context.value;
  if (step.safeAfterCancellation && step.phase !== "teardown") {
    context.issues.push({
      code: "custom",
      path: ["safeAfterCancellation"],
      message: "Only teardown steps can be safe after cancellation",
      input: step,
    });
  }
  const extractionNames = step.extractions.map((item) => item.variable);
  if (new Set(extractionNames).size !== extractionNames.length) {
    context.issues.push({
      code: "custom",
      path: ["extractions"],
      message: "Extraction variable names must be unique",
      input: step,
    });
  }
});

export const workflowDefinitionSchema: z.ZodType<ApiTestWorkflowDefinition> = z.object({
  id: idSchema,
  backendId: idSchema,
  name: z.string().trim().min(1, "Workflow name is required").max(100),
  description: z.string().trim().max(500).optional(),
  enabled: z.boolean(),
  stopOnFailure: z.boolean(),
  environmentId: idSchema.optional(),
  dataTableId: idSchema.optional(),
  steps: z.array(workflowStepSchema).max(200),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).check((context) => {
  const workflow = context.value;
  if (new Set(workflow.steps.map((step) => step.id)).size !== workflow.steps.length) {
    context.issues.push({
      code: "custom",
      path: ["steps"],
      message: "Workflow step IDs must be unique",
      input: workflow,
    });
  }
  const names = workflow.steps.flatMap((step) => step.extractions.map((item) => item.variable));
  if (new Set(names).size !== names.length) {
    context.issues.push({
      code: "custom",
      path: ["steps"],
      message: "Runtime extraction variables cannot collide across steps",
      input: workflow,
    });
  }
});

export type WorkflowReferenceCatalog = {
  ready: boolean;
  backendId: string;
  testCaseIds: ReadonlySet<string>;
  /** Contract cases available to contract steps. */
  contractTestCaseIds?: ReadonlySet<string>;
  environmentIds: ReadonlySet<string>;
  dataTableIds: ReadonlySet<string>;
  reservedVariableNames?: ReadonlySet<string>;
};

export function reconcileWorkflowReferences(
  workflow: ApiTestWorkflowDefinition,
  catalog: WorkflowReferenceCatalog
): ApiTestWorkflowDefinition {
  if (!catalog.ready || workflow.backendId !== catalog.backendId) return workflow;
  const environmentId = workflow.environmentId && catalog.environmentIds.has(workflow.environmentId)
    ? workflow.environmentId
    : undefined;
  const dataTableId = workflow.dataTableId && catalog.dataTableIds.has(workflow.dataTableId)
    ? workflow.dataTableId
    : undefined;
  const steps = workflow.steps.filter((step) => stepReferenceExists(step, catalog));
  if (
    environmentId === workflow.environmentId &&
    dataTableId === workflow.dataTableId &&
    steps.length === workflow.steps.length
  ) {
    return workflow;
  }
  return {
    ...workflow,
    environmentId,
    dataTableId,
    steps,
  };
}

export function workflowReferencesAreValid(
  workflow: Pick<
    ApiTestWorkflowDefinition,
    "backendId" | "environmentId" | "dataTableId" | "steps"
  >,
  catalog: WorkflowReferenceCatalog
): boolean {
  return Boolean(
    catalog.ready &&
    workflow.backendId === catalog.backendId &&
    (!workflow.environmentId || catalog.environmentIds.has(workflow.environmentId)) &&
    (!workflow.dataTableId || catalog.dataTableIds.has(workflow.dataTableId)) &&
    workflow.steps.every((step) => stepReferenceExists(step, catalog))
  );
}

/** A step resolves against its own catalogue: contract steps are not HTTP cases. */
function stepReferenceExists(
  step: Pick<ApiTestWorkflowStep, "kind" | "testCaseId">,
  catalog: WorkflowReferenceCatalog
): boolean {
  return step.kind === "contract"
    ? (catalog.contractTestCaseIds?.has(step.testCaseId) ?? false)
    : catalog.testCaseIds.has(step.testCaseId);
}

export function workflowCollisionErrors(
  workflow: ApiTestWorkflowDefinition,
  reservedNames: ReadonlySet<string>
): string[] {
  const extracted = workflow.steps.flatMap((step) => step.extractions.map((item) => item.variable));
  return [...new Set(extracted.filter((name) => reservedNames.has(name)))]
    .map((name) => `Runtime variable ${name} collides with environment or data variables`);
}

export function moveWorkflowStep(
  steps: readonly ApiTestWorkflowStep[],
  stepId: string,
  toIndex: number
): ApiTestWorkflowStep[] {
  const fromIndex = steps.findIndex((step) => step.id === stepId);
  if (fromIndex === -1) return steps as ApiTestWorkflowStep[];
  const target = Math.max(0, Math.min(toIndex, steps.length - 1));
  if (target === fromIndex || steps[target].phase !== steps[fromIndex].phase) {
    return steps as ApiTestWorkflowStep[];
  }
  const next = [...steps];
  const [step] = next.splice(fromIndex, 1);
  next.splice(target, 0, step);
  return next;
}

/** Extension seam for future persisted reusable login/setup/cleanup fragments. */
export type WorkflowFragmentDefinition = {
  id: string;
  backendId: string;
  name: string;
  steps: ReadonlyArray<Omit<ApiTestWorkflowStep, "id">>;
};

export type WorkflowFragmentResolver = (
  fragmentId: string,
  backendId: string
) => WorkflowFragmentDefinition | undefined;
