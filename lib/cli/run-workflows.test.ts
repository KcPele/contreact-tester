import { describe, expect, it } from "vitest";
import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import { selectWorkflows } from "./run-workflows";

function content(workflows: unknown[]): TestingProjectContent {
  return {
    backend: { id: "b-1", name: "Core", baseUrlReference: "core" },
    endpoints: [],
    testCases: [],
    suites: [],
    workflows,
    environments: [],
    dataTables: [],
  } as unknown as TestingProjectContent;
}

const workflow = (id: string, enabled = true) => ({
  id, backendId: "b-1", name: `flow ${id}`, enabled,
  stopOnFailure: false, steps: [],
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
});

describe("selectWorkflows", () => {
  it("selects every enabled workflow by default", () => {
    const plans = selectWorkflows(content([workflow("a"), workflow("b")]));

    expect(plans.map((plan) => plan.workflowId)).toEqual(["a", "b"]);
  });

  it("skips disabled workflows rather than failing them", () => {
    const plans = selectWorkflows(content([workflow("a", false), workflow("b")]));

    expect(plans.map((plan) => plan.workflowId)).toEqual(["b"]);
  });

  it("restricts to one workflow by id", () => {
    const plans = selectWorkflows(content([workflow("a"), workflow("b")]), { workflowId: "b" });

    expect(plans.map((plan) => plan.workflowId)).toEqual(["b"]);
  });

  it("selects nothing for an unknown id, so the caller can report it", () => {
    expect(selectWorkflows(content([workflow("a")]), { workflowId: "missing" })).toEqual([]);
  });

  it("selects nothing when a project has no workflows", () => {
    expect(selectWorkflows(content([]))).toEqual([]);
  });
});
