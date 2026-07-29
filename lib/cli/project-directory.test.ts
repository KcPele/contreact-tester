import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  digestTestingProjectContent,
  manifestContent,
} from "@/lib/testing/project-manifest/canonical";
import type { TestingProjectManifest } from "@/lib/testing/project-manifest";
import type { ApiTestCase } from "@/lib/testing/types";
import { loadProject } from "./load-project";
import {
  entityFileName,
  PROJECT_FILE,
  readProjectDirectory,
  writeProjectDirectory,
} from "./project-directory";

async function manifest(): Promise<TestingProjectManifest> {
  const base = {
    schemaVersion: 1 as const,
    generatedBy: { name: "test", version: "1.0.0", generatedAt: "2026-01-01T00:00:00.000Z" },
    backend: { id: "backend-1", name: "Core", baseUrlReference: "core" },
    endpoints: [{
      id: "endpoint-1",
      backendId: "backend-1",
      name: "Health",
      method: "GET" as const,
      path: "/health",
      parameters: [],
      responses: [],
    }],
    testCases: [{
      id: "case-1",
      endpointId: "endpoint-1",
      name: "health returns 200",
      enabled: true,
      requestVariant: "default",
      source: "manual",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      assertions: [{
        id: "a-1",
        kind: "status-equals",
        label: "status is 200",
        enabled: true,
        expected: 200,
      }],
    } as ApiTestCase],
    suites: [],
    workflows: [],
    environments: [],
    dataTables: [],
  };
  return { ...base, contentDigest: await digestTestingProjectContent(manifestContent(base)) };
}

describe("entityFileName", () => {
  it("produces a filesystem-safe stable name", () => {
    expect(entityFileName("endpoint-1")).toBe("endpoint-1.json");
    expect(entityFileName("Users/{id}")).toBe("users-id.json");
    expect(entityFileName("///")).toBe("entity.json");
  });
});

describe("project directory", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "ct-dir-"));
  });

  it("writes one file per entity plus a project root", async () => {
    const written = await writeProjectDirectory(await manifest(), directory);

    expect(written).toContain(PROJECT_FILE);
    expect(await readdir(join(directory, "endpoints"))).toEqual(["endpoint-1.json"]);
    expect(await readdir(join(directory, "tests"))).toEqual(["case-1.json"]);
  });

  it("keeps collections out of the project root file", async () => {
    await writeProjectDirectory(await manifest(), directory);
    const root = JSON.parse(await readFile(join(directory, PROJECT_FILE), "utf8")) as Record<string, unknown>;

    expect(root.endpoints).toBeUndefined();
    expect(root.testCases).toBeUndefined();
    expect(root.backend).toBeDefined();
  });

  it("round-trips to an identical manifest", async () => {
    const original = await manifest();
    await writeProjectDirectory(original, directory);
    const read = await readProjectDirectory(directory);

    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.manifest).toEqual(original);
  });

  it("writes byte-identical files on repeated export", async () => {
    const original = await manifest();
    await writeProjectDirectory(original, directory);
    const first = await readFile(join(directory, "tests", "case-1.json"), "utf8");
    await writeProjectDirectory(original, directory);
    const second = await readFile(join(directory, "tests", "case-1.json"), "utf8");

    expect(second).toBe(first);
  });

  it("removes files for entities deleted since the last export", async () => {
    const original = await manifest();
    await writeProjectDirectory(original, directory);
    await writeFile(join(directory, "tests", "stale.json"), "{}", "utf8");

    await writeProjectDirectory(original, directory);

    expect(await readdir(join(directory, "tests"))).toEqual(["case-1.json"]);
  });

  it("reports a directory that is not a project", async () => {
    const read = await readProjectDirectory(directory);

    expect(read.ok).toBe(false);
  });
});

describe("loadProject", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "ct-load-"));
  });

  it("loads an unpacked directory and a single manifest identically", async () => {
    const original = await manifest();
    const filePath = join(directory, "single.json");
    await writeFile(filePath, JSON.stringify(original), "utf8");
    const projectDir = join(directory, "project");
    await writeProjectDirectory(original, projectDir);

    const fromFile = await loadProject(filePath);
    const fromDirectory = await loadProject(projectDir);

    expect(fromFile.ok && fromDirectory.ok).toBe(true);
    if (!fromFile.ok || !fromDirectory.ok) return;
    expect(fromDirectory.fromDirectory).toBe(true);
    expect(fromFile.fromDirectory).toBe(false);
    expect(fromDirectory.manifest.testCases).toEqual(fromFile.manifest.testCases);
  });

  it("recomputes the digest so hand edits are accepted rather than falsely rejected", async () => {
    const projectDir = join(directory, "project");
    await writeProjectDirectory(await manifest(), projectDir);
    const casePath = join(projectDir, "tests", "case-1.json");
    const testCase = JSON.parse(await readFile(casePath, "utf8")) as Record<string, unknown>;
    testCase.name = "renamed by hand";
    await writeFile(casePath, JSON.stringify(testCase), "utf8");

    const loaded = await loadProject(projectDir);

    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.manifest.testCases[0].name).toBe("renamed by hand");
  });

  it("still rejects unsafe evidence in a hand-edited directory", async () => {
    const projectDir = join(directory, "project");
    await writeProjectDirectory(await manifest(), projectDir);
    const endpointPath = join(projectDir, "endpoints", "endpoint-1.json");
    const endpoint = JSON.parse(await readFile(endpointPath, "utf8")) as Record<string, unknown>;
    endpoint.responses = [{ status: "200", schema: { type: "string", const: "leaked" } }];
    await writeFile(endpointPath, JSON.stringify(endpoint), "utf8");

    const loaded = await loadProject(projectDir);

    expect(loaded.ok).toBe(false);
  });

  it("reports a missing path rather than throwing", async () => {
    const loaded = await loadProject(join(directory, "absent"));

    expect(loaded.ok).toBe(false);
  });
});
