import { describe, expect, test } from "vitest";
import type { ApiTestCase, ApiTestDataTable, ApiTestEnvironment } from "./types";
import {
  buildDataDrivenIterations,
  type DataDrivenAdapterInput,
} from "./data-driven-adapter";

const testCase: ApiTestCase = {
  id: "case-one",
  endpointId: "endpoint-one",
  name: "Fetch {{data.user}}",
  enabled: true,
  requestVariant: "default",
  assertions: [{
    id: "assert-one",
    kind: "body-path-equals",
    label: "Matches tenant",
    enabled: true,
    path: "tenant",
    expected: "{{env.tenant}}",
  }],
  source: "manual",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const environment: ApiTestEnvironment = {
  id: "env-one",
  backendId: "backend-one",
  name: "Staging",
  variables: [
    { id: "var-one", name: "host", value: "https://staging.example.com" },
    { id: "var-two", name: "tenant", value: "acme" },
  ],
  secretReferences: [{
    id: "secret-one",
    name: "apiKey",
    source: "runtime",
    reference: "vault/staging/api-key",
  }],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const table: ApiTestDataTable = {
  id: "table-one",
  backendId: "backend-one",
  name: "Users",
  columns: ["user"],
  rows: [
    { id: "row-one", enabled: true, values: { user: "ada" } },
    { id: "row-two", enabled: false, values: { user: "grace" } },
  ],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("data-driven runner adapter", () => {
  test("creates one iteration per enabled row and returns redaction values", () => {
    const result = buildDataDrivenIterations({
      backendId: "backend-one",
      testCase,
      endpoint: {
        id: "endpoint-one",
        backendId: "backend-one",
        name: "User",
        method: "POST",
        url: "{{env.host}}/users/{{data.user}}",
        queryParams: [{ name: "tenant", value: "{{env.tenant}}", enabled: true, required: true }],
        headers: { "x-api-key": "{{secret.apiKey}}" },
        body: '{"user":"{{data.user}}"}',
      },
      environment,
      table,
      runtimeSecrets: { "vault/staging/api-key": "do-not-store" },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.iterations).toHaveLength(1);
    expect(result.iterations[0]).toMatchObject({
      id: "case-one:table-one:row-one",
      rowId: "row-one",
      endpoint: {
        url: "https://staging.example.com/users/ada",
        headers: { "x-api-key": "do-not-store" },
      },
      testCase: { name: "Fetch ada", assertions: [{ expected: "acme" }] },
    });
    expect(result.redactionValues).toEqual(["do-not-store"]);
    expect(JSON.stringify(environment)).not.toContain("do-not-store");
  });

  test("returns missing secret references and rejects cross-backend inputs", () => {
    const missing = buildDataDrivenIterations({
      backendId: "backend-one",
      testCase,
      endpoint: { id: "endpoint-one", backendId: "backend-one", name: "User", method: "GET", url: "/", body: "", headers: { key: "{{secret.apiKey}}" } },
      environment,
      runtimeSecrets: {},
    });
    expect(missing).toMatchObject({ ok: false, errors: [{ expression: "secret.apiKey" }] });

    expect(buildDataDrivenIterations({
      backendId: "backend-two",
      testCase,
      endpoint: { id: "endpoint-one", backendId: "backend-one", name: "User", method: "GET", url: "/", body: "" },
      environment,
      runtimeSecrets: {},
    })).toMatchObject({ ok: false, errors: [{ expression: "backend" }] });
  });

  test("rejects a test case paired with another endpoint", () => {
    expect(buildDataDrivenIterations({
      backendId: "backend-one",
      testCase,
      endpoint: { id: "endpoint-two", backendId: "backend-one", name: "Other", method: "GET", url: "/", body: "" },
      environment,
      runtimeSecrets: {},
    })).toMatchObject({
      ok: false,
      errors: [{ expression: "endpoint", message: "Test case and endpoint IDs do not match" }],
    });
  });

  test("rejects malformed runtime fields at the adapter boundary", () => {
    const input = {
      backendId: "backend-one",
      testCase: {
        ...testCase,
        assertions: [{ ...testCase.assertions[0], kind: "unsupported" }],
      },
      endpoint: { id: "endpoint-one", backendId: "backend-one", name: "User", method: "GET", url: "/", body: "", headers: { key: 42 } },
      environment,
      runtimeSecrets: {},
    } as unknown as DataDrivenAdapterInput;

    expect(buildDataDrivenIterations(input)).toMatchObject({
      ok: false,
      errors: [{ expression: "input" }],
    });
  });

  test("uses normalized Zod output when resolving templates", () => {
    const result = buildDataDrivenIterations({
      backendId: "backend-one",
      testCase: { ...testCase, name: "Fetch" },
      endpoint: { id: "endpoint-one", backendId: "backend-one", name: "User", method: "GET", url: "/{{env.host}}", body: "" },
      environment: {
        ...environment,
        variables: [
          { id: "var", name: " host ", value: "normalized" },
          { id: "tenant", name: "tenant", value: "acme" },
        ],
        secretReferences: [],
      },
      runtimeSecrets: {},
    });

    expect(result).toMatchObject({
      ok: true,
      iterations: [{ endpoint: { url: "/normalized" } }],
    });
  });

  test("retains a structural mutation plan across environment materialization", () => {
    const requestMutationPlan = {
      version: 1 as const,
      mutations: [{
        id: "remove-tenant" as const,
        kind: "remove" as const,
        target: { location: "query" as const, name: "tenant" },
      }],
    };
    const result = buildDataDrivenIterations({
      backendId: "backend-one",
      testCase: { ...testCase, name: "Fetch", requestMutationPlan },
      endpoint: { id: "endpoint-one", backendId: "backend-one", name: "User", method: "GET", url: "/", body: "" },
      environment,
      runtimeSecrets: { "vault/staging/api-key": "do-not-store" },
    });
    expect(result).toMatchObject({
      ok: true,
      iterations: [{ testCase: { requestMutationPlan } }],
    });
    expect(result.ok && result.iterations[0].testCase.requestMutationPlan).not.toBe(requestMutationPlan);
  });

  test("rejects cyclic mutation plans at the adapter boundary", () => {
    const cyclic: Record<string, unknown> = { version: 1, mutations: [] };
    cyclic.self = cyclic;
    const result = buildDataDrivenIterations({
      backendId: "backend-one",
      testCase: { ...testCase, requestMutationPlan: cyclic as never },
      endpoint: { id: "endpoint-one", backendId: "backend-one", name: "User", method: "GET", url: "/", body: "" },
      environment,
      runtimeSecrets: {},
    });
    expect(result).toMatchObject({ ok: false, errors: [{ expression: "requestMutationPlan" }] });
  });
});
