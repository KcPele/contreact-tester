import { describe, expect, test } from "vitest";
import {
  moveWorkflowStep,
  parseResponseExtraction,
  reconcileWorkflowReferences,
  workflowCollisionErrors,
  workflowDefinitionSchema,
  type ApiTestWorkflowDefinition,
} from "./workflow-definitions";

const timestamp = "2026-01-01T00:00:00.000Z";
const workflow: ApiTestWorkflowDefinition = {
  id: "workflow-one",
  backendId: "backend-one",
  name: "Login and test",
  enabled: true,
  stopOnFailure: true,
  environmentId: "env-one",
  dataTableId: "table-one",
  steps: [
    {
      id: "setup",
      testCaseId: "case-setup",
      phase: "setup",
      enabled: true,
      safeAfterCancellation: false,
      conditions: [],
      extractions: [{
        id: "token",
        variable: "authToken",
        source: { kind: "body", path: "data.token" },
        valueType: "string",
        secret: true,
      }],
    },
    {
      id: "teardown",
      testCaseId: "case-cleanup",
      phase: "teardown",
      enabled: true,
      safeAfterCancellation: true,
      conditions: [],
      extractions: [],
    },
  ],
  createdAt: timestamp,
  updatedAt: timestamp,
};

describe("workflow definitions", () => {
  test("validates extraction paths, variables, phase safety, and collisions", () => {
    expect(workflowDefinitionSchema.safeParse(workflow).success).toBe(true);
    expect(parseResponseExtraction({
      id: "unsafe",
      variable: "token",
      source: { kind: "body", path: "__proto__.token" },
    }).success).toBe(false);
    expect(parseResponseExtraction({
      id: "header",
      variable: "constructor",
      source: { kind: "header", name: "authorization" },
    }).success).toBe(false);
    expect(workflowDefinitionSchema.safeParse({
      ...workflow,
      steps: [{ ...workflow.steps[0], safeAfterCancellation: true }],
    }).success).toBe(false);
    expect(workflowDefinitionSchema.safeParse({
      ...workflow,
      steps: workflow.steps.map((step) => ({
        ...step,
        extractions: [{ id: step.id, variable: "same", source: { kind: "header", name: "x-id" } }],
      })),
    }).success).toBe(false);
  });

  test("reorders deterministically without changing phases implicitly", () => {
    expect(moveWorkflowStep(workflow.steps, "teardown", 0)).toBe(workflow.steps);
    const samePhase = [
      { ...workflow.steps[0], id: "setup-one" },
      { ...workflow.steps[0], id: "setup-two", extractions: [] },
      workflow.steps[1],
    ];
    expect(moveWorkflowStep(samePhase, "setup-two", 0).map((step) => step.id))
      .toEqual(["setup-two", "setup-one", "teardown"]);
    expect(moveWorkflowStep(workflow.steps, "missing", 0)).toBe(workflow.steps);
  });

  test("preserves references until catalogs are ready, then removes stale values", () => {
    const unavailable = reconcileWorkflowReferences(workflow, {
      ready: false,
      backendId: "backend-one",
      testCaseIds: new Set(),
      environmentIds: new Set(),
      dataTableIds: new Set(),
    });
    expect(unavailable).toBe(workflow);

    const reconciled = reconcileWorkflowReferences(workflow, {
      ready: true,
      backendId: "backend-one",
      testCaseIds: new Set(["case-cleanup"]),
      environmentIds: new Set(),
      dataTableIds: new Set(["table-one"]),
    });
    expect(reconciled.steps.map((step) => step.id)).toEqual(["teardown"]);
    expect(reconciled.environmentId).toBeUndefined();
    expect(reconciled.dataTableId).toBe("table-one");
  });

  test("reports collisions with selected environment and table variables", () => {
    expect(workflowCollisionErrors(workflow, new Set(["authToken", "tenant"])))
      .toEqual(["Runtime variable authToken collides with environment or data variables"]);
  });
});
