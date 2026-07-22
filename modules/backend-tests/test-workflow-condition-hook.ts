"use client";

import type { WorkflowCondition } from "@/lib/testing/workflow-conditions";
import { workflowConditionSchema } from "@/lib/testing/workflow-conditions";

export function useTestWorkflowConditions(
  conditions: WorkflowCondition[],
  onChange: (conditions: WorkflowCondition[]) => void
) {
  function add() {
    onChange([...conditions, {
      id: crypto.randomUUID(),
      source: "environment",
      name: "",
      operator: "exists",
    }]);
  }

  function update(id: string, patch: Partial<WorkflowCondition>) {
    onChange(conditions.map((item) => item.id === id
      ? { ...item, ...patch } as WorkflowCondition
      : item));
  }

  function remove(id: string) {
    onChange(conditions.filter((item) => item.id !== id));
  }

  function setSource(id: string, source: WorkflowCondition["source"]) {
    update(id, {
      source,
      name: source === "status" ? undefined : "",
      expected: undefined,
    });
  }

  function setOperator(id: string, operator: WorkflowCondition["operator"], expected: WorkflowCondition["expected"]) {
    update(id, {
      operator,
      expected: operator === "exists" || operator === "not-exists"
        ? undefined
        : expected,
    });
  }

  function setExpected(condition: WorkflowCondition, raw: string) {
    update(condition.id, {
      expected: condition.source === "status" ? Number(raw) : raw,
    });
  }

  return {
    add,
    update,
    remove,
    setSource,
    setOperator,
    setExpected,
    validation: (condition: WorkflowCondition) => workflowConditionSchema.safeParse(condition),
  };
}
