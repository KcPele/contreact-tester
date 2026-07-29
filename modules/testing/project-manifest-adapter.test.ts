import { describe, expect, test } from "vitest";
import { serializeTestingProjectManifest } from "@/lib/testing/project-manifest";
import type { ApiTestCase } from "@/lib/testing/types";
import {
  applyBackendTestingProjectImport,
  exportBackendTestingProject,
  planBackendTestingProjectImport,
  selectBackendTestingProject,
  type TestingProjectStoreSnapshot,
} from "./project-manifest-adapter";

const timestamp = "2026-07-29T12:00:00.000Z";

function testCase(id: string, endpointId: string): ApiTestCase {
  return {
    id,
    endpointId,
    name: id,
    enabled: true,
    requestVariant: "default",
    assertions: [{
      id: `${id}-assertion`,
      kind: "status-equals",
      label: "Status",
      enabled: true,
      config: { status: 200 },
    }],
    source: "manual",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function state(): TestingProjectStoreSnapshot {
  return {
    backend: { id: "backend-a", name: "Backend A" },
    defaultBackendId: "backend-a",
    endpoints: [
      {
        id: "endpoint-a",
        name: "Users",
        method: "GET",
        url: "https://user:password@example.test/users?token=secret",
        body: '{"raw":"sample"}',
        headers: { Authorization: "Bearer secret" },
        responseDefinitions: [{ status: "200", description: "OK" }],
      },
      {
        id: "endpoint-b",
        backendId: "backend-b",
        name: "Foreign",
        method: "GET",
        url: "https://other.test/private",
        body: "",
      },
    ],
    testCases: [testCase("case-a", "endpoint-a"), testCase("case-b", "endpoint-b")],
    suites: [{
      id: "suite-a",
      backendId: "backend-a",
      name: "Suite A",
      testCaseIds: ["case-a"],
      stopOnFailure: true,
      createdAt: timestamp,
      updatedAt: timestamp,
    }],
    workflows: [],
    environments: [{
      id: "env-a",
      backendId: "backend-a",
      name: "CI",
      variables: [{ id: "var-a", name: "region", value: "west" }],
      secretReferences: [{
        id: "secret-a",
        name: "serviceKey",
        source: "runtime",
        reference: "vault/secret/path",
      }],
      createdAt: timestamp,
      updatedAt: timestamp,
    }],
    dataTables: [],
  };
}

describe("testing project UI adapter", () => {
  test("selects only backend definitions without accepting profile credentials", () => {
    const source = state();
    const original = structuredClone(source);
    const selected = selectBackendTestingProject(source);

    expect(selected.backend).toEqual({
      id: "backend-a",
      name: "Backend A",
      baseUrlReference: "BACKEND_BASE_URL",
    });
    expect(selected.endpoints.map((item) => item.id)).toEqual(["endpoint-a"]);
    expect(selected.testCases.map((item) => item.id)).toEqual(["case-a"]);
    expect(source).toEqual(original);
  });

  test("exports no URLs, samples, auth headers, or secret locators", async () => {
    const result = await exportBackendTestingProject(state(), timestamp);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const serialized = serializeTestingProjectManifest(result.value);

    expect(result.value.endpoints[0].path).toBe("/users");
    expect(result.value.environments[0].secretReferences).toEqual([
      { id: "secret-a", name: "serviceKey" },
    ]);
    for (const forbidden of [
      "example.test",
      "password",
      "token=secret",
      "Bearer secret",
      "raw",
      "vault/secret/path",
    ]) expect(serialized).not.toContain(forbidden);
  });

  test("returns validation errors and previews each conflict policy", async () => {
    const source = state();
    const invalid = await planBackendTestingProjectImport(source, "{", "skip");
    expect(invalid).toEqual({
      ok: false,
      errors: [{ path: "manifest", message: "Manifest must be valid bounded JSON" }],
    });

    const exported = await exportBackendTestingProject(source, timestamp);
    if (!exported.ok) throw new Error("fixture export failed");
    for (const policy of ["skip", "replace", "rename"] as const) {
      const planned = await planBackendTestingProjectImport(
        source,
        exported.value,
        policy
      );
      expect(planned.ok).toBe(true);
      if (planned.ok) {
        expect(planned.value.conflictPolicy).toBe(policy);
        expect(planned.value.actions).toContainEqual(expect.objectContaining({
          entity: "endpoint",
          action: policy,
        }));
      }
    }
  });

  test("preserves manual values on skip and strips them on explicit replace", async () => {
    const source = state();
    const exported = await exportBackendTestingProject(source, timestamp);
    if (!exported.ok) throw new Error("fixture export failed");

    const skipped = await applyBackendTestingProjectImport(
      source,
      exported.value,
      "skip"
    );
    expect(skipped.ok).toBe(true);
    if (!skipped.ok) return;
    expect(skipped.value.endpoints).toEqual(source.endpoints);
    expect(skipped.value.environments).toEqual(source.environments);

    const replaced = await applyBackendTestingProjectImport(
      source,
      exported.value,
      "replace"
    );
    expect(replaced.ok).toBe(true);
    if (!replaced.ok) return;
    const local = replaced.value.endpoints.find((item) => item.id === "endpoint-a");
    const foreign = replaced.value.endpoints.find((item) => item.id === "endpoint-b");
    expect(local).toMatchObject({ url: "/users", body: "" });
    expect(local?.headers).toBeUndefined();
    expect(foreign).toEqual(source.endpoints[1]);
    expect(replaced.value.environments[0].secretReferences[0]).toEqual({
      id: "secret-a",
      name: "serviceKey",
      source: "runtime",
      reference: "serviceKey",
    });
  });

  test("rejects IDs that collide with another backend", async () => {
    const source = state();
    const exported = await exportBackendTestingProject(source, timestamp);
    if (!exported.ok) throw new Error("fixture export failed");
    const forged = structuredClone(exported.value);
    forged.endpoints[0].id = "endpoint-b";
    forged.testCases[0].endpointId = "endpoint-b";
    const digestSource = {
      schemaVersion: forged.schemaVersion,
      backend: forged.backend,
      endpoints: forged.endpoints,
      testCases: forged.testCases,
      suites: forged.suites,
      workflows: forged.workflows,
      environments: forged.environments,
      dataTables: forged.dataTables,
    };
    const { digestTestingProjectContent } = await import("@/lib/testing/project-manifest");
    forged.contentDigest = await digestTestingProjectContent(digestSource);

    const planned = await planBackendTestingProjectImport(source, forged, "rename");
    expect(planned).toEqual({
      ok: false,
      errors: [{
        path: "endpoints.0.id",
        message: "ID collides with a definition owned by another backend",
      }],
    });
  });

  test("treats orphaned existing test-case IDs as foreign", async () => {
    const source = state();
    source.testCases = [
      ...source.testCases,
      testCase("orphan-case", "endpoint-not-hydrated"),
    ];
    const exported = await exportBackendTestingProject(source, timestamp);
    if (!exported.ok) throw new Error("fixture export failed");
    const forged = structuredClone(exported.value);
    forged.testCases[0].id = "orphan-case";
    forged.suites[0].testCaseIds = ["orphan-case"];
    const { digestTestingProjectContent } = await import("@/lib/testing/project-manifest");
    forged.contentDigest = await digestTestingProjectContent({
      schemaVersion: forged.schemaVersion,
      backend: forged.backend,
      endpoints: forged.endpoints,
      testCases: forged.testCases,
      suites: forged.suites,
      workflows: forged.workflows,
      environments: forged.environments,
      dataTables: forged.dataTables,
    });

    const planned = await planBackendTestingProjectImport(source, forged, "replace");
    expect(planned).toEqual({
      ok: false,
      errors: [{
        path: "testCases.0.id",
        message: "ID collides with a definition owned by another backend",
      }],
    });
  });
});
