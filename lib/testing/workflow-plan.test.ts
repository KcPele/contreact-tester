import { describe, expect, test } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import type { ApiTestCase, ApiTestDataTable, ApiTestEnvironment } from "./types";
import type { ApiTestWorkflowDefinition } from "./workflow-definitions";
import { buildWorkflowPlan, materializeWorkflowExecution } from "./workflow-plan";
import { runTestWorkflow } from "./workflow";

const timestamp = "2026-07-22T00:00:00.000Z";
const endpoint: EndpointConfig = { id: "endpoint", backendId: "backend", name: "Users", method: "GET", url: "{{env.host}}/users/{{data.user}}", body: "", headers: { authorization: "Bearer {{secret.apiKey}}", "x-session": "{{runtime.session}}" } };
const testCase: ApiTestCase = { id: "case", endpointId: endpoint.id, name: "User", enabled: true, requestVariant: "default", assertions: [{ id: "status", kind: "status-equals", label: "status", enabled: true, expected: 200 }], source: "manual", createdAt: timestamp, updatedAt: timestamp };
const environment: ApiTestEnvironment = { id: "env", backendId: "backend", name: "Staging", variables: [{ id: "host", name: "host", value: "https://example.test" }], secretReferences: [{ id: "secret", name: "apiKey", source: "runtime", reference: "vault/api" }], createdAt: timestamp, updatedAt: timestamp };
const table: ApiTestDataTable = { id: "table", backendId: "backend", name: "Users", columns: ["user"], rows: [{ id: "one", enabled: true, values: { user: "ada" } }, { id: "off", enabled: false, values: { user: "grace" } }, { id: "two", enabled: true, values: { user: "lin" } }], createdAt: timestamp, updatedAt: timestamp };
const workflow: ApiTestWorkflowDefinition = { id: "workflow", backendId: "backend", name: "Users", enabled: true, stopOnFailure: true, environmentId: environment.id, dataTableId: table.id, steps: [{ id: "step", testCaseId: testCase.id, phase: "test", enabled: true, safeAfterCancellation: false, extractions: [], conditions: [] }], createdAt: timestamp, updatedAt: timestamp };

describe("workflow execution plan", () => {
  test("expands enabled rows without persisting secret values", () => {
    const result = buildWorkflowPlan({ backendId: "backend", workflow, testCases: [testCase], endpoints: [endpoint], environments: [environment], dataTables: [table], runtimeSecrets: { "vault/api": "raw-secret" } });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.input.iterations?.map((iteration) => [iteration.id, iteration.rowId])).toEqual([["workflow:table:one", "one"], ["workflow:table:two", "two"]]);
    expect(result.executions).toHaveLength(2);
    expect(JSON.stringify(result.input)).not.toContain("raw-secret");
    expect(result.redactionValues).toEqual(["raw-secret"]);
  });

  test("materializes runtime extraction values just before a request", () => {
    const result = buildWorkflowPlan({ backendId: "backend", workflow, testCases: [testCase], endpoints: [endpoint], environments: [environment], dataTables: [{ ...table, rows: [table.rows[0]] }], runtimeSecrets: { "vault/api": "raw-secret" } });
    if (!result.ok) throw new Error("expected plan");
    const materialized = materializeWorkflowExecution(result.executions[0], {
      session: { name: "session", value: "session-42", displayValue: "[REDACTED]", secret: true, source: "body:session" },
    });
    expect(materialized).toMatchObject({ ok: true, endpoint: { url: "https://example.test/users/ada", headers: { authorization: "Bearer raw-secret", "x-session": "session-42" } } });
    expect(materialized.ok && materialized.redactionValues).toEqual(["raw-secret", "session-42"]);
  });

  test("chains extracted variables into later requests and redacts all evidence", async () => {
    const setupCase = { ...testCase, id: "setup", endpointId: "setup-endpoint", name: "Login" };
    const mainCase = { ...testCase, id: "main", endpointId: "main-endpoint", name: "Fetch" };
    const setupEndpoint = { ...endpoint, id: "setup-endpoint", url: "{{env.host}}/login", headers: { "x-key": "{{secret.apiKey}}" } };
    const mainEndpoint = { ...endpoint, id: "main-endpoint", url: "{{env.host}}/users", headers: { "x-session": "{{runtime.session}}" } };
    const chainedWorkflow: ApiTestWorkflowDefinition = {
      ...workflow,
      dataTableId: undefined,
      steps: [
        { ...workflow.steps[0], id: "login", testCaseId: "setup", phase: "setup", extractions: [{ id: "session", variable: "session", source: { kind: "body", path: "session" }, secret: true }] },
        { ...workflow.steps[0], id: "fetch", testCaseId: "main" },
      ],
    };
    const plan = buildWorkflowPlan({ backendId: "backend", workflow: chainedWorkflow, testCases: [setupCase, mainCase], endpoints: [setupEndpoint, mainEndpoint], environments: [environment], dataTables: [], runtimeSecrets: { "vault/api": "raw-api-key" } });
    if (!plan.ok) throw new Error(plan.errors.join("; "));
    const descriptors = new Map(plan.executions.map((item) => [item.id, item]));
    const outcome = await runTestWorkflow(plan.input, async (_input, context) => {
      const descriptor = descriptors.get(context.executionId ?? "");
      if (!descriptor) throw new Error("missing descriptor");
      const resolved = materializeWorkflowExecution(descriptor, context.variables);
      if (!resolved.ok) throw new Error(resolved.errors.join("; "));
      if (descriptor.testCase.id === "main") {
        expect(resolved.endpoint.headers?.["x-session"]).toBe("session-secret");
      }
      return {
        request: { method: "GET", url: resolved.endpoint.url, headers: resolved.endpoint.headers ?? {} },
        response: { status: 200, headers: {}, body: descriptor.testCase.id === "setup" ? { session: "session-secret" } : {}, durationMs: 1 },
        testCase: resolved.testCase,
        secretValues: resolved.redactionValues,
      };
    });
    expect(outcome.run.status).toBe("passed");
    expect(JSON.stringify(outcome.run)).not.toContain("raw-api-key");
    expect(JSON.stringify(outcome.run)).not.toContain("session-secret");
  });

  test("fails unresolved runtime templates clearly", () => {
    const result = buildWorkflowPlan({ backendId: "backend", workflow: { ...workflow, dataTableId: undefined }, testCases: [testCase], endpoints: [{ ...endpoint, url: "{{runtime.missing}}" }], environments: [environment], dataTables: [], runtimeSecrets: { "vault/api": "raw-secret" } });
    if (!result.ok) throw new Error("expected plan");
    const materialized = materializeWorkflowExecution(result.executions[0], {});
    expect(materialized).toMatchObject({ ok: false });
    expect(!materialized.ok && materialized.errors).toContain("Missing runtime variable: missing");
  });

  test.each([
    ["environment", { source: "environment", name: "region" }, "environment"],
    ["data", { source: "data", name: "user" }, "data table"],
  ] as const)("requires configuration used only by a %s condition", (_label, condition, message) => {
    const conditioned: ApiTestWorkflowDefinition = {
      ...workflow,
      environmentId: undefined,
      dataTableId: undefined,
      steps: [{
        ...workflow.steps[0],
        conditions: [{ id: "condition", operator: "exists", ...condition }],
      }],
    };
    const plainEndpoint = { ...endpoint, url: "/users", headers: {} };
    const result = buildWorkflowPlan({ backendId: "backend", workflow: conditioned, testCases: [testCase], endpoints: [plainEndpoint], environments: [], dataTables: [], runtimeSecrets: {} });
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.errors.join(" ").toLowerCase()).toContain(message);
  });

  test.each([
    ["missing environment", { environments: [] }, "environment"],
    ["missing table", { dataTables: [] }, "data table"],
    ["missing secret", { runtimeSecrets: {} }, "vault/api"],
    ["cross-backend endpoint", { endpoints: [{ ...endpoint, backendId: "other" }] }, "another backend"],
  ])("rejects %s", (_name, patch, message) => {
    const result = buildWorkflowPlan({ backendId: "backend", workflow, testCases: [testCase], endpoints: [endpoint], environments: [environment], dataTables: [table], runtimeSecrets: { "vault/api": "raw-secret" }, ...patch });
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.errors.join(" ").toLowerCase()).toContain(message);
  });
});
