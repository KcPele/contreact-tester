import { describe, expect, test } from "vitest";
import {
  evaluateWorkflowCondition,
  evaluateWorkflowConditions,
  workflowConditionSchema,
} from "./workflow-conditions";

const context = {
  environment: { tenant: "acme" },
  data: { userId: "42" },
  runtime: {
    token: {
      name: "token",
      value: "abc",
      displayValue: "[REDACTED]",
      secret: true,
      source: "body:data.token",
    },
  },
  earlierStatus: 201,
};

describe("workflow conditions", () => {
  test("evaluates deterministic variables and earlier status", () => {
    expect(evaluateWorkflowConditions([
      { id: "env", source: "environment", name: "tenant", operator: "equals", expected: "acme" },
      { id: "runtime", source: "runtime", name: "token", operator: "exists" },
      { id: "status", source: "status", operator: "equals", expected: 201 },
    ], context)).toEqual({ matches: true });
  });

  test("fails closed for missing or non-scalar values", () => {
    expect(evaluateWorkflowCondition(
      { id: "missing", source: "data", name: "missing", operator: "equals", expected: "x" },
      context
    )).toMatchObject({ matches: false });
    expect(evaluateWorkflowCondition(
      { id: "object", source: "runtime", name: "payload", operator: "equals", expected: "x" },
      {
        ...context,
        runtime: {
          payload: { name: "payload", value: { id: "1" }, displayValue: {}, secret: false, source: "body" },
        },
      }
    )).toEqual({ matches: false, reason: "Only scalar values can be compared" });
  });

  test("validates source-specific names and integer statuses", () => {
    expect(workflowConditionSchema.safeParse({
      id: "bad",
      source: "environment",
      operator: "exists",
    }).success).toBe(false);
    expect(workflowConditionSchema.safeParse({
      id: "bad-status",
      source: "status",
      name: "not-used",
      operator: "equals",
      expected: 200.5,
    }).success).toBe(false);
  });
});
