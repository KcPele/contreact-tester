import { z } from "zod";
import type { RuntimeVariableContext, RuntimeValue } from "./extraction";

export const workflowConditionSourceSchema = z.enum([
  "environment",
  "data",
  "runtime",
  "status",
]);
export const workflowConditionOperatorSchema = z.enum([
  "exists",
  "not-exists",
  "equals",
  "not-equals",
]);
const conditionValueSchema = z.union([
  z.string(),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);

export const workflowConditionSchema = z.object({
  id: z.string().min(1).max(160),
  source: workflowConditionSourceSchema,
  name: z.string().trim().min(1).max(100).optional(),
  operator: workflowConditionOperatorSchema,
  expected: conditionValueSchema.optional(),
}).check((context) => {
  const condition = context.value;
  if (condition.source !== "status" && !condition.name) {
    context.issues.push({
      code: "custom",
      path: ["name"],
      message: "Variable name is required",
      input: condition,
    });
  }
  if (condition.source === "status" && condition.name !== undefined) {
    context.issues.push({
      code: "custom",
      path: ["name"],
      message: "Status predicates do not use a variable name",
      input: condition,
    });
  }
  if (
    (condition.operator === "equals" || condition.operator === "not-equals") &&
    condition.expected === undefined
  ) {
    context.issues.push({
      code: "custom",
      path: ["expected"],
      message: "Comparison value is required",
      input: condition,
    });
  }
  if (condition.source === "status" && condition.expected !== undefined) {
    if (typeof condition.expected !== "number" || !Number.isInteger(condition.expected)) {
      context.issues.push({
        code: "custom",
        path: ["expected"],
        message: "Earlier status must be an integer",
        input: condition,
      });
    }
  }
});

export type WorkflowCondition = z.infer<typeof workflowConditionSchema>;

export type WorkflowConditionContext = {
  environment: Readonly<Record<string, string>>;
  data: Readonly<Record<string, string>>;
  runtime: RuntimeVariableContext;
  earlierStatus?: number;
};

export type WorkflowConditionResult =
  | { matches: true }
  | { matches: false; reason: string };

function valueFor(
  condition: WorkflowCondition,
  context: WorkflowConditionContext
): RuntimeValue | undefined {
  if (condition.source === "status") return context.earlierStatus;
  if (condition.source === "environment") return context.environment[condition.name ?? ""];
  if (condition.source === "data") return context.data[condition.name ?? ""];
  return context.runtime[condition.name ?? ""]?.value;
}

function isScalar(value: RuntimeValue | undefined): value is string | number | boolean | null {
  return value === null || ["string", "number", "boolean"].includes(typeof value);
}

export function evaluateWorkflowCondition(
  condition: WorkflowCondition,
  context: WorkflowConditionContext
): WorkflowConditionResult {
  const parsed = workflowConditionSchema.safeParse(condition);
  if (!parsed.success) return { matches: false, reason: parsed.error.issues[0].message };
  const value = valueFor(parsed.data, context);
  if (parsed.data.operator === "exists") {
    return value !== undefined ? { matches: true } : { matches: false, reason: "Value is missing" };
  }
  if (parsed.data.operator === "not-exists") {
    return value === undefined ? { matches: true } : { matches: false, reason: "Value exists" };
  }
  if (!isScalar(value)) {
    return { matches: false, reason: "Only scalar values can be compared" };
  }
  const equal = Object.is(value, parsed.data.expected);
  const matches = parsed.data.operator === "equals" ? equal : !equal;
  return matches ? { matches: true } : { matches: false, reason: "Comparison did not match" };
}

export function evaluateWorkflowConditions(
  conditions: readonly WorkflowCondition[],
  context: WorkflowConditionContext
): WorkflowConditionResult {
  for (const condition of conditions) {
    const result = evaluateWorkflowCondition(condition, context);
    if (!result.matches) return result;
  }
  return { matches: true };
}
