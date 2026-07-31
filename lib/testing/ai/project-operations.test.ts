import { describe, expect, it } from "vitest";
import { exportTestingProject } from "@/lib/testing/project-manifest";
import type { TestingProjectExportSnapshot } from "@/lib/testing/project-manifest";
import { buildCoverageEvidence } from "./coverage-evidence";
import { operationsFromProject } from "./project-operations";

const timestamp = "2026-07-31T00:00:00.000Z";

function snapshot(): TestingProjectExportSnapshot {
  return {
    backend: { id: "backend-1", name: "Core", baseUrlReference: "BACKEND_BASE_URL" },
    endpoints: [
      {
        id: "endpoint-1",
        backendId: "backend-1",
        name: "Get post",
        method: "GET",
        url: "https://api.example.com/posts/{id}?draft=1",
        body: "",
        parameterDefinitions: [
          { name: "id", location: "path", required: true, schema: { type: "integer" } },
          { name: "draft", location: "query", required: false },
          { name: "authorization", location: "header", required: true, schema: { type: "string" } },
        ],
        responseDefinitions: [
          { status: "200", description: "ok", schema: { type: "object" } },
          { status: "404", description: "missing" },
        ],
      },
    ],
    testCases: [
      {
        id: "case-1",
        endpointId: "endpoint-1",
        name: "returns 200",
        enabled: true,
        requestVariant: "default",
        assertions: [
          {
            id: "a-1",
            kind: "status-equals",
            label: "status 200",
            enabled: true,
            config: { status: 200 },
          },
        ],
        source: "manual",
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    suites: [],
    workflows: [],
    environments: [],
    dataTables: [],
  };
}

async function manifest() {
  return exportTestingProject(snapshot(), {
    name: "test",
    version: "1",
    generatedAt: timestamp,
  });
}

describe("deriving operations from a stored project", () => {
  it("keeps only value-free metadata", async () => {
    const derived = operationsFromProject({
      teamId: "team-1",
      backendId: "backend-1",
      manifest: await manifest(),
    });
    expect(derived).not.toBeNull();
    const [operation] = derived!.operations;
    // Origin and query string are stripped by the portable format, so the
    // derived path can never carry a target host into a prompt.
    expect(operation.path).toBe("/posts/{id}");
    expect(operation.documentedStatuses).toEqual([200, 404]);
    // Parameter order follows the manifest's canonical sort, not authoring
    // order, so the derived evidence is stable across exports.
    expect(operation.requiredParameters).toEqual([
      { name: "authorization", location: "header", typed: true },
      { name: "id", location: "path", typed: true },
    ]);
    expect(operation.authenticationRequired).toBe(true);
  });

  it("produces evidence the analyzer accepts", async () => {
    const derived = operationsFromProject({
      teamId: "team-1",
      backendId: "backend-1",
      manifest: await manifest(),
    });
    const evidence = buildCoverageEvidence(derived!);
    expect(evidence.inputHash).toMatch(/^[a-f0-9]+$/);
    expect(evidence.evidence.operations).toHaveLength(1);
    expect(evidence.evidence.gaps.length).toBeGreaterThan(0);
  });

  it("hashes identically for identical projects, so staleness is detectable", async () => {
    const first = buildCoverageEvidence(
      operationsFromProject({ teamId: "t", backendId: "backend-1", manifest: await manifest() })!
    );
    const second = buildCoverageEvidence(
      operationsFromProject({ teamId: "t", backendId: "backend-1", manifest: await manifest() })!
    );
    expect(first.inputHash).toBe(second.inputHash);
  });

  it("changes the hash when the project changes", async () => {
    const base = buildCoverageEvidence(
      operationsFromProject({ teamId: "t", backendId: "backend-1", manifest: await manifest() })!
    );
    const changed = await exportTestingProject(
      {
        ...snapshot(),
        endpoints: [
          {
            ...snapshot().endpoints[0],
            responseDefinitions: [{ status: "200", description: "ok", schema: { type: "object" } }],
          },
        ],
      },
      { name: "test", version: "1", generatedAt: timestamp }
    );
    const after = buildCoverageEvidence(
      operationsFromProject({ teamId: "t", backendId: "backend-1", manifest: changed })!
    );
    expect(after.inputHash).not.toBe(base.inputHash);
  });
});

describe("what it refuses", () => {
  it("rejects a manifest for a different backend", async () => {
    expect(
      operationsFromProject({
        teamId: "team-1",
        backendId: "someone-elses-backend",
        manifest: await manifest(),
      })
    ).toBeNull();
  });

  it("rejects stored JSON that is not a valid manifest", () => {
    expect(
      operationsFromProject({ teamId: "t", backendId: "b", manifest: { nonsense: true } })
    ).toBeNull();
    expect(
      operationsFromProject({ teamId: "t", backendId: "b", manifest: null })
    ).toBeNull();
  });

  it("drops a test case whose endpoint is not in the project", async () => {
    const withOrphan = await manifest();
    const tampered = {
      ...withOrphan,
      testCases: [
        ...withOrphan.testCases,
        { ...withOrphan.testCases[0], id: "case-2", endpointId: "endpoint-gone" },
      ],
    };
    // Validation rejects the dangling reference outright, which is the
    // stronger guarantee: orphaned evidence never reaches the derivation.
    expect(
      operationsFromProject({ teamId: "t", backendId: "backend-1", manifest: tampered })
    ).toBeNull();
  });
});
