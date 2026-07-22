import { beforeEach, describe, expect, test, vi } from "vitest";
import type { NewTestWorkflow } from "./test-workflows-store";

const storage = vi.hoisted(() => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
  };
});
vi.stubGlobal("localStorage", storage);

import { useTestWorkflowsStore } from "./test-workflows-store";

const catalog = {
  ready: true,
  backendId: "backend-one",
  testCaseIds: new Set(["case-one", "case-two", "case-three"]),
  environmentIds: new Set(["env-one"]),
  dataTableIds: new Set(["table-one"]),
};

const workflow: NewTestWorkflow = {
  backendId: "backend-one",
  name: "Smoke workflow",
  enabled: true,
  stopOnFailure: true,
  environmentId: "env-one",
  dataTableId: "table-one",
  steps: [
    {
      id: "step-one",
      testCaseId: "case-one",
      phase: "setup",
      enabled: true,
      safeAfterCancellation: false,
      conditions: [],
      extractions: [{
        id: "extract-one",
        variable: "token",
        source: { kind: "header", name: "authorization" },
        secret: true,
      }],
    },
    {
      id: "step-two",
      testCaseId: "case-two",
      phase: "teardown",
      enabled: true,
      safeAfterCancellation: true,
      conditions: [],
      extractions: [],
    },
  ],
};

describe("useTestWorkflowsStore", () => {
  beforeEach(() => {
    storage.clear();
    useTestWorkflowsStore.setState({ workflows: [] });
  });

  test("adds, updates, duplicates, toggles, and deletes definitions", () => {
    const id = useTestWorkflowsStore.getState().addWorkflow(workflow, catalog);
    expect(id).toBeTruthy();
    if (!id) return;

    useTestWorkflowsStore.getState().toggleWorkflow(id, false);
    expect(useTestWorkflowsStore.getState().workflows[0].enabled).toBe(false);
    const duplicateId = useTestWorkflowsStore.getState().duplicateWorkflow(id, catalog);
    expect(duplicateId).toBeTruthy();
    expect(useTestWorkflowsStore.getState().workflows[1].name).toBe("Smoke workflow copy");
    expect(useTestWorkflowsStore.getState().workflows[1].steps[0].id).not.toBe("step-one");
    expect(useTestWorkflowsStore.getState().workflows[1].steps[0].extractions[0].id)
      .not.toBe("extract-one");

    useTestWorkflowsStore.getState().removeWorkflow(id);
    expect(useTestWorkflowsStore.getState().workflows.map((item) => item.id))
      .toEqual([duplicateId]);
  });

  test("mutates ordered steps through validated helpers", () => {
    const id = useTestWorkflowsStore.getState().addWorkflow(workflow, catalog);
    expect(id).toBeTruthy();
    if (!id) return;

    useTestWorkflowsStore.getState().moveStep(id, "step-two", 0);
    expect(useTestWorkflowsStore.getState().workflows[0].steps.map((step) => step.id))
      .toEqual(["step-one", "step-two"]);
    const copyId = useTestWorkflowsStore.getState().duplicateStep(id, "step-one", catalog);
    expect(copyId).toBeTruthy();
    expect(useTestWorkflowsStore.getState().workflows[0].steps).toHaveLength(3);
    expect(useTestWorkflowsStore.getState().workflows[0].steps[1].extractions[0].variable)
      .toBe("token_copy");
    const addedId = useTestWorkflowsStore.getState().addStep(id, {
      testCaseId: "case-three",
      phase: "setup",
      enabled: true,
      safeAfterCancellation: false,
      conditions: [],
      extractions: [],
    }, catalog);
    expect(addedId).toBeTruthy();
    if (addedId) useTestWorkflowsStore.getState().moveStep(id, addedId, 0);
    expect(useTestWorkflowsStore.getState().workflows[0].steps[0].id).toBe(addedId);

    expect(useTestWorkflowsStore.getState().updateStep(id, "step-one", {
      safeAfterCancellation: true,
    }, catalog)).toBe(false);
    useTestWorkflowsStore.getState().removeStep(id, "step-one");
    expect(useTestWorkflowsStore.getState().workflows[0].steps.some((step) => step.id === "step-one"))
      .toBe(false);
  });

  test("rejects missing, cross-backend, or not-yet-hydrated references at mutation boundaries", () => {
    expect(useTestWorkflowsStore.getState().addWorkflow({
      ...workflow,
      steps: [{ ...workflow.steps[0], testCaseId: "missing" }],
    }, catalog)).toBeNull();
    expect(useTestWorkflowsStore.getState().addWorkflow(workflow, {
      ...catalog,
      ready: false,
    })).toBeNull();
    expect(useTestWorkflowsStore.getState().addWorkflow(workflow, {
      ...catalog,
      backendId: "backend-two",
    })).toBeNull();
  });

  test("does not delete references during hydration, then reconciles once ready", async () => {
    const timestamp = "2026-01-01T00:00:00.000Z";
    storage.setItem("ct-test-workflows", JSON.stringify({
      state: {
        workflows: [{
          ...workflow,
          id: "persisted",
          createdAt: timestamp,
          updatedAt: timestamp,
        }],
      },
      version: 1,
    }));

    await useTestWorkflowsStore.persist.rehydrate();
    expect(useTestWorkflowsStore.getState().workflows[0]).toMatchObject({
      environmentId: "env-one",
      dataTableId: "table-one",
      steps: [{ testCaseId: "case-one" }, { testCaseId: "case-two" }],
    });

    useTestWorkflowsStore.getState().reconcileReferences({
      ready: false,
      backendId: "backend-one",
      testCaseIds: new Set(),
      environmentIds: new Set(),
      dataTableIds: new Set(),
    });
    expect(useTestWorkflowsStore.getState().workflows[0].steps).toHaveLength(2);

    useTestWorkflowsStore.getState().reconcileReferences({
      ready: true,
      backendId: "backend-one",
      testCaseIds: new Set(["case-two"]),
      environmentIds: new Set(),
      dataTableIds: new Set(["table-one"]),
    });
    expect(useTestWorkflowsStore.getState().workflows[0]).toMatchObject({
      dataTableId: "table-one",
      steps: [{ testCaseId: "case-two" }],
    });
    expect(useTestWorkflowsStore.getState().workflows[0].environmentId).toBeUndefined();
  });

  test("migrates legacy steps with safe defaults and drops malformed records", async () => {
    storage.setItem("ct-test-workflows", JSON.stringify({
      state: {
        workflows: [
          {
            id: "legacy",
            backendId: "backend-one",
            name: "Legacy",
            steps: [{ id: "legacy-step", testCaseId: "case-one" }],
          },
          { id: "bad" },
        ],
      },
      version: 0,
    }));

    await useTestWorkflowsStore.persist.rehydrate();
    expect(useTestWorkflowsStore.getState().workflows).toHaveLength(1);
    expect(useTestWorkflowsStore.getState().workflows[0]).toMatchObject({
      id: "legacy",
      enabled: true,
      stopOnFailure: false,
      steps: [{ phase: "test", enabled: true, safeAfterCancellation: false }],
    });
  });
});
