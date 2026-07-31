import { describe, expect, test } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import type { ApiTestCase, ApiTestDataTable, ApiTestEnvironment, ApiTestSuite } from "../types";
import type { ApiTestWorkflowDefinition } from "../workflow-definitions";
import {
  applyTestingProjectImport,
  canonicalStringify,
  digestTestingProjectContent,
  exportTestingProject,
  planTestingProjectImport,
  serializeTestingProjectManifest,
  validateTestingProjectManifest,
  type TestingProjectExportSnapshot,
  type TestingProjectManifest,
  type TestingProjectSnapshot,
} from ".";

const timestamp = "2026-07-29T10:00:00.000Z";

function testCase(id = "case-ü"): ApiTestCase {
  return {
    id,
    endpointId: "endpoint-ü",
    name: "Unicode ✓",
    enabled: true,
    requestVariant: "default",
    requestMutationPlan: {
      version: 1,
      mutations: [{ id: "remove-q", kind: "remove", target: { location: "query", name: "q" } }],
    },
    assertions: [{
      id: "assert-status", kind: "status-equals", label: "Status", enabled: true, expected: 200,
    }],
    source: "manual",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function endpoint(): EndpointConfig {
  return {
    id: "endpoint-ü",
    backendId: "backend-1",
    name: "Users 世界",
    method: "POST",
    url: "https://user:raw-password@example.test/users/{id}?access_token=raw-query-secret",
    body: '{"raw":"request-sample-secret"}',
    headers: { Authorization: "Bearer raw-header-secret" },
    pathParams: { id: "raw-path-sample" },
    queryParams: [{ name: "q", value: "raw-query-value", required: true, enabled: true }],
    parameterDefinitions: [{
      name: "q", location: "query", required: true,
      schema: {
        type: "string", minLength: 1, example: "nested-raw-example",
        default: "nested-raw-default", const: "nested-raw-const", enum: ["nested-raw-enum"],
      }, example: "raw-parameter-example",
    }],
    requestContentType: "application/json",
    requestBodyDefinition: {
      required: true,
      contentType: "application/json",
      schema: { type: "object", properties: { displayName: { type: "string" } } },
      example: { raw: "request-example" },
    },
    responseDefinitions: [{
      status: "200", description: "Success", contentType: "application/json",
      schema: { type: "object", properties: { id: { type: "string" } } },
      example: "raw-response-example",
    }],
  };
}

function suite(): ApiTestSuite {
  return {
    id: "suite-1", backendId: "backend-1", name: "Suite", testCaseIds: ["case-ü"],
    stopOnFailure: true, createdAt: timestamp, updatedAt: timestamp,
  };
}

function environment(): ApiTestEnvironment {
  return {
    id: "env-1", backendId: "backend-1", name: "Staging",
    variables: [{ id: "variable-1", name: "tenant", value: "acme" }],
    secretReferences: [{ id: "reference-1", name: "serviceKey", source: "runtime", reference: "vault/staging/service-key" }],
    createdAt: timestamp, updatedAt: timestamp,
  };
}

function dataTable(): ApiTestDataTable {
  return {
    id: "table-1", backendId: "backend-1", name: "Rows", columns: ["user"],
    rows: [{ id: "row-1", enabled: true, values: { user: "Ada ✓" } }],
    createdAt: timestamp, updatedAt: timestamp,
  };
}

function workflow(): ApiTestWorkflowDefinition {
  return {
    id: "workflow-1", backendId: "backend-1", name: "Flow", enabled: true,
    stopOnFailure: true, environmentId: "env-1", dataTableId: "table-1",
    steps: [{
      id: "step-1", testCaseId: "case-ü", phase: "test", enabled: true,
      safeAfterCancellation: false, extractions: [], conditions: [],
    }],
    createdAt: timestamp, updatedAt: timestamp,
  };
}

function snapshot(): TestingProjectExportSnapshot {
  return {
    backend: { id: "backend-1", name: "Backend 世界", baseUrlReference: "API_BASE_URL" },
    endpoints: [endpoint()], testCases: [testCase()], suites: [suite()],
    workflows: [workflow()], environments: [environment()], dataTables: [dataTable()],
  };
}

const generatedBy = { name: "contract-tester", version: "1.0.0", generatedAt: timestamp };

function portable(manifest: TestingProjectManifest): TestingProjectSnapshot {
  return {
    backend: structuredClone(manifest.backend),
    endpoints: structuredClone(manifest.endpoints),
    testCases: structuredClone(manifest.testCases),
    suites: structuredClone(manifest.suites),
    workflows: structuredClone(manifest.workflows),
    environments: structuredClone(manifest.environments),
    dataTables: structuredClone(manifest.dataTables),
  };
}

async function resign(input: TestingProjectManifest): Promise<TestingProjectManifest> {
  const value = structuredClone(input) as TestingProjectManifest;
  value.contentDigest = await digestTestingProjectContent({
    schemaVersion: value.schemaVersion,
    backend: value.backend,
    endpoints: value.endpoints,
    testCases: value.testCases,
    suites: value.suites,
    workflows: value.workflows,
    environments: value.environments,
    dataTables: value.dataTables,
  });
  return value;
}

describe("portable testing project manifest", () => {
  test("exports deterministic portable content without runtime samples or credentials", async () => {
    const input = snapshot();
    const original = structuredClone(input);
    const first = await exportTestingProject(input, generatedBy);
    const reordered = await exportTestingProject({
      ...input,
      endpoints: [...input.endpoints].reverse(),
      testCases: [...input.testCases].reverse(),
      suites: [...input.suites].reverse(),
    }, generatedBy);

    expect(serializeTestingProjectManifest(first)).toBe(serializeTestingProjectManifest(reordered));
    expect(first.contentDigest).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(first.testCases[0].assertions[0]).toMatchObject({
      kind: "status-equals", config: { status: 200 },
    });
    expect(first.endpoints[0].path).toBe("/users/{id}");
    const serialized = serializeTestingProjectManifest(first);
    for (const forbidden of [
      "raw-password", "raw-query-secret", "request-sample-secret", "raw-header-secret",
      "raw-path-sample", "raw-query-value", "raw-parameter-example", "request-example",
      "raw-response-example", "nested-raw-example", "nested-raw-default", "nested-raw-const",
      "nested-raw-enum",
      "Authorization", "vault/staging/service-key",
    ]) expect(serialized).not.toContain(forbidden);
    expect(first.environments[0].secretReferences).toEqual([{
      id: "reference-1", name: "serviceKey",
    }]);
    expect(input).toEqual(original);
  });

  test("strips protocol-relative authority credentials and bounds schema traversal", async () => {
    const networkPath = snapshot();
    networkPath.endpoints[0].url = "//alice:hunter2@example.test/users/{id}?token=live";
    const exported = await exportTestingProject(networkPath, generatedBy);
    expect(exported.endpoints[0].path).toBe("/users/{id}");
    expect(serializeTestingProjectManifest(exported)).not.toContain("hunter2");

    const cyclic = snapshot();
    const schema: Record<string, unknown> = { type: "object" };
    schema.properties = { self: schema };
    cyclic.endpoints[0].requestBodyDefinition = { required: true, schema };
    await expect(exportTestingProject(cyclic, generatedBy)).rejects.toThrow(/repeated|cyclic/i);

    const oversizedSchema = snapshot();
    oversizedSchema.endpoints[0].requestBodyDefinition = {
      required: true, schema: { type: "string", pattern: "x".repeat(132_000) },
    };
    await expect(exportTestingProject(oversizedSchema, generatedBy)).rejects.toThrow(/byte limit/i);
  });

  test("roundtrips canonical Unicode content and rejects forged or unsupported manifests", async () => {
    const manifest = await exportTestingProject(snapshot(), generatedBy);
    const parsed = await validateTestingProjectManifest(serializeTestingProjectManifest(manifest));
    expect(parsed).toMatchObject({ ok: true, manifest: { backend: { name: "Backend 世界" } } });

    const forged = structuredClone(manifest);
    forged.testCases[0].name = "Tampered";
    expect(await validateTestingProjectManifest(forged)).toMatchObject({
      ok: false, errors: [{ path: "contentDigest" }],
    });
    const unsupported = await resign({ ...manifest, schemaVersion: 2 as never });
    const result = await validateTestingProjectManifest(unsupported);
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.errors.some((error) => error.path === "schemaVersion")).toBe(true);
  });

  test("migrates a safely defaultable legacy request variant", async () => {
    const manifest = await exportTestingProject(snapshot(), generatedBy);
    delete (manifest.testCases[0] as Partial<ApiTestCase>).requestVariant;
    const result = await validateTestingProjectManifest(await resign(manifest));
    expect(result).toMatchObject({
      ok: true, manifest: { testCases: [{ requestVariant: "default" }] },
    });
  });

  test.each([
    ["endpoint", (value: TestingProjectManifest) => { value.testCases[0].endpointId = "missing"; }],
    ["case", (value: TestingProjectManifest) => { value.suites[0].testCaseIds = ["missing"]; }],
    ["environment", (value: TestingProjectManifest) => { value.workflows[0].environmentId = "missing"; }],
    ["table", (value: TestingProjectManifest) => { value.workflows[0].dataTableId = "missing"; }],
    ["workflow case", (value: TestingProjectManifest) => { value.workflows[0].steps[0].testCaseId = "missing"; }],
    ["cross backend", (value: TestingProjectManifest) => { value.environments[0].backendId = "other"; }],
  ])("rejects dangling or cross-backend %s references", async (_name, mutate) => {
    const manifest = await exportTestingProject(snapshot(), generatedBy);
    mutate(manifest);
    const result = await validateTestingProjectManifest(await resign(manifest));
    expect(result).toMatchObject({ ok: false });
  });

  test("rejects duplicate IDs and invalid assertion, mutation, and workflow definitions", async () => {
    const mutations = [
      (value: TestingProjectManifest) => { value.testCases.push(structuredClone(value.testCases[0])); },
      (value: TestingProjectManifest) => { (value.testCases[0].assertions[0] as { config: { status: number } }).config.status = 999; },
      (value: TestingProjectManifest) => { value.testCases[0].requestMutationPlan = { version: 1, mutations: [{ id: "bad", kind: "remove", target: { location: "body", path: ["__proto__"] } }] }; },
      (value: TestingProjectManifest) => { value.workflows[0].steps[0].safeAfterCancellation = true; },
      (value: TestingProjectManifest) => { value.endpoints[0].parameters.push(structuredClone(value.endpoints[0].parameters[0])); },
      (value: TestingProjectManifest) => { value.endpoints[0].parameters[0].schema = { type: 123 } as never; },
    ];
    for (const mutate of mutations) {
      const manifest = await exportTestingProject(snapshot(), generatedBy);
      mutate(manifest);
      expect(await validateTestingProjectManifest(await resign(manifest))).toMatchObject({ ok: false });
    }
  });

  test("rejects unsafe, deep, oversized, unknown, and secret-looking untrusted content", async () => {
    const manifest = await exportTestingProject(snapshot(), generatedBy);
    const unsafe = JSON.parse(serializeTestingProjectManifest(manifest));
    unsafe.environments[0].variables[0].password = "hidden";
    expect(await validateTestingProjectManifest(unsafe)).toMatchObject({ ok: false });
    const prototypeKey = JSON.parse(
      serializeTestingProjectManifest(manifest).replace('"backend":{', '"backend":{"__proto__":{"polluted":true},')
    );
    expect(await validateTestingProjectManifest(prototypeKey)).toMatchObject({ ok: false });
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();

    const namedSecret = structuredClone(manifest);
    namedSecret.environments[0].variables[0].name = "api_key";
    expect(await validateTestingProjectManifest(await resign(namedSecret))).toMatchObject({ ok: false });

    const valuedSecret = structuredClone(manifest);
    valuedSecret.dataTables[0].rows[0].values.user = "Bearer abc.def.ghi";
    expect(await validateTestingProjectManifest(await resign(valuedSecret))).toMatchObject({ ok: false });

    const leakedLocator = structuredClone(manifest) as TestingProjectManifest & {
      environments: Array<{ secretReferences: Array<{ reference?: string }> }>;
    };
    leakedLocator.environments[0].secretReferences[0].reference =
      "https://alice:hunter2@vault.test/secret?token=live";
    expect(await validateTestingProjectManifest(await resign(leakedLocator))).toMatchObject({ ok: false });

    const deep = structuredClone(manifest);
    let schema: Record<string, unknown> = {};
    deep.endpoints[0].requestBody = { required: true, schema: schema as never };
    for (let index = 0; index < 35; index += 1) schema = schema.child = {} as Record<string, unknown>;
    expect(await validateTestingProjectManifest(deep)).toMatchObject({ ok: false });

    const oversized = structuredClone(manifest);
    oversized.backend.name = `Backend ${"x".repeat(5_300_000)}`;
    expect(await validateTestingProjectManifest(oversized)).toMatchObject({ ok: false });
  });

  test("previews skip by default and preserves existing manual edits", async () => {
    const manifest = await exportTestingProject(snapshot(), generatedBy);
    const current = portable(manifest);
    current.testCases[0].name = "Local manual edit";
    const planned = await planTestingProjectImport(current, manifest);
    expect(planned).toMatchObject({ ok: true, preview: { conflictPolicy: "skip" } });
    if (!planned.ok) return;
    expect(planned.preview.actions.every((action) => action.action === "skip")).toBe(true);
    const applied = await applyTestingProjectImport(current, manifest);
    expect(applied.testCases[0].name).toBe("Local manual edit");
    expect(applied).not.toBe(current);
  });

  test("supports explicit replacement and deterministic graph-safe renaming", async () => {
    const manifest = await exportTestingProject(snapshot(), generatedBy);
    const current = portable(manifest);
    current.testCases[0].name = "Local edit";
    const replaced = await planTestingProjectImport(current, manifest, { conflictPolicy: "replace" });
    if (!replaced.ok) throw new Error("replacement planning failed");
    expect((await applyTestingProjectImport(current, manifest, { conflictPolicy: "replace" })).testCases[0].name).toBe("Unicode ✓");

    const renamed = await planTestingProjectImport(current, manifest, { conflictPolicy: "rename" });
    if (!renamed.ok) throw new Error("rename planning failed");
    const applied = await applyTestingProjectImport(current, manifest, { conflictPolicy: "rename" });
    expect(applied.testCases.map((item) => item.id)).toContain("case-ü~imported");
    expect(applied.endpoints.map((item) => item.id)).toContain("endpoint-ü~imported");
    expect(applied.suites.find((item) => item.id === "suite-1~imported")?.testCaseIds)
      .toEqual(["case-ü~imported"]);
    expect(applied.workflows.find((item) => item.id === "workflow-1~imported")?.steps[0].testCaseId)
      .toBe("case-ü~imported");

    const maxId = "x".repeat(160);
    const withMaxId = structuredClone(manifest);
    withMaxId.dataTables.push({ ...structuredClone(withMaxId.dataTables[0]), id: maxId });
    const signedMaxId = await resign(withMaxId);
    const maxPlan = await planTestingProjectImport(portable(signedMaxId), signedMaxId, {
      conflictPolicy: "rename",
    });
    if (!maxPlan.ok) throw new Error("max-length rename planning failed");
    const action = maxPlan.preview.actions.find((item) => item.sourceId === maxId);
    expect(action?.targetId.length).toBeLessThanOrEqual(160);
  });

  test("applies deterministically and rejects a tampered manifest", async () => {
    const manifest = await exportTestingProject(snapshot(), generatedBy);
    const empty: TestingProjectSnapshot = {
      backend: structuredClone(manifest.backend), endpoints: [], testCases: [], suites: [],
      workflows: [], environments: [], dataTables: [],
    };
    const firstPlan = await planTestingProjectImport(empty, manifest);
    if (!firstPlan.ok) throw new Error("first planning failed");
    const first = await applyTestingProjectImport(empty, manifest);
    const secondPlan = await planTestingProjectImport(first, manifest);
    if (!secondPlan.ok) throw new Error("second planning failed");
    const second = await applyTestingProjectImport(first, manifest);
    expect(canonicalStringify(second)).toBe(canonicalStringify(first));

    const tampered = structuredClone(manifest);
    tampered.testCases[0].endpointId = "missing";
    await expect(applyTestingProjectImport(first, await resign(tampered))).rejects.toThrow("Dangling");
  });
});

describe("gate policy travels with the project", () => {
  const quarantine = [
    { testCaseId: "case-ü", reason: "Flaky under load", quarantinedAt: timestamp },
  ];
  const aggregateAssertions = [
    {
      id: "threshold-p95",
      kind: "latency-percentile-under" as const,
      label: "p95 under 1s",
      enabled: true,
      config: { percentile: 95 as const, maxMs: 1_000 },
    },
  ];

  test("exports quarantine and thresholds so CI gates on what the app gates on", async () => {
    const manifest = await exportTestingProject(
      { ...snapshot(), quarantine, aggregateAssertions },
      generatedBy
    );
    expect(manifest.quarantine).toEqual(quarantine);
    expect(manifest.aggregateAssertions).toEqual(aggregateAssertions);
    // The digest covers them, so a hand-edited threshold is rejected.
    const tampered = structuredClone(manifest);
    tampered.aggregateAssertions![0].config = { percentile: 95, maxMs: 999_999 };
    const validated = await validateTestingProjectManifest(tampered);
    expect(validated.ok).toBe(false);
  });

  test("omits both when there is nothing to carry, keeping older digests stable", async () => {
    const withoutPolicy = await exportTestingProject(snapshot(), generatedBy);
    const withEmptyPolicy = await exportTestingProject(
      { ...snapshot(), quarantine: [], aggregateAssertions: [] },
      generatedBy
    );
    expect(withoutPolicy.quarantine).toBeUndefined();
    expect(withoutPolicy.contentDigest).toBe(withEmptyPolicy.contentDigest);
  });

  test("rejects a threshold the app itself would reject", async () => {
    await expect(
      exportTestingProject(
        {
          ...snapshot(),
          aggregateAssertions: [
            {
              id: "bad",
              kind: "latency-max-under",
              label: "negative budget",
              enabled: true,
              config: { maxMs: -1 },
            },
          ],
        },
        generatedBy
      )
    ).rejects.toThrow();
  });

  test("import replaces gate policy rather than merging two versions of it", async () => {
    const manifest = await exportTestingProject(
      { ...snapshot(), quarantine, aggregateAssertions },
      generatedBy
    );
    const current: TestingProjectSnapshot = {
      ...portable(manifest),
      quarantine: [{ testCaseId: "other", reason: "local only", quarantinedAt: timestamp }],
    };
    const applied = await applyTestingProjectImport(current, manifest);
    expect(applied.quarantine).toEqual(quarantine);
    expect(applied.aggregateAssertions).toEqual(aggregateAssertions);
  });
});
