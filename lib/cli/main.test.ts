import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  digestTestingProjectContent,
  manifestContent,
} from "@/lib/testing/project-manifest/canonical";
import type { TestingProjectManifest } from "@/lib/testing/project-manifest";
import type { ApiTestCase } from "@/lib/testing/types";
import { runCli } from "./main";
import type { CliEnvironment } from "./runtime-config";

async function writeManifest(
  directory: string,
  overrides: Partial<TestingProjectManifest> = {}
): Promise<string> {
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
    ...overrides,
  };
  const contentDigest = await digestTestingProjectContent(manifestContent(base));
  const manifest = { ...base, contentDigest };
  const path = join(directory, "project.json");
  await writeFile(path, JSON.stringify(manifest), "utf8");
  return path;
}

function io(environment: CliEnvironment, fetchImplementation?: typeof fetch) {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    cli: {
      stdout: (line: string) => out.push(line),
      stderr: (line: string) => err.push(line),
      environment,
      fetchImplementation,
    },
  };
}

const okFetch = (async () =>
  new Response(JSON.stringify({ status: "ok" }), {
    status: 200,
    headers: { "content-type": "application/json" },
  })) as unknown as typeof fetch;

describe("runCli", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "ct-cli-"));
  });

  it("exits 0 when every assertion passes", async () => {
    const path = await writeManifest(directory);
    const { cli, out } = io({ CT_BASE_URL_CORE: "https://api.example.test" }, okFetch);

    const code = await runCli(["run", path], cli);

    expect(code).toBe(0);
    expect(out.join("\n")).toContain("1/1 passed");
  });

  it("exits 1 when a case fails", async () => {
    const path = await writeManifest(directory);
    const failing = (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch;
    const { cli } = io({ CT_BASE_URL_CORE: "https://api.example.test" }, failing);

    const code = await runCli(["run", path], cli);

    expect(code).toBe(1);
  });

  it("exits 2 and names the missing variable when the base URL is unset", async () => {
    const path = await writeManifest(directory);
    const { cli, err } = io({}, okFetch);

    const code = await runCli(["run", path], cli);

    expect(code).toBe(2);
    expect(err.join("\n")).toContain("CT_BASE_URL_CORE");
  });

  it("exits 2 for an unreadable manifest", async () => {
    const { cli, err } = io({ CT_BASE_URL_CORE: "https://api.example.test" }, okFetch);

    const code = await runCli(["run", join(directory, "absent.json")], cli);

    expect(code).toBe(2);
    expect(err.join("\n")).toContain("Cannot read project");
  });

  it("exits 2 for a manifest whose digest does not match its content", async () => {
    const path = await writeManifest(directory);
    const tampered = JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
    (tampered.backend as { name: string }).name = "Tampered";
    await writeFile(path, JSON.stringify(tampered), "utf8");
    const { cli, err } = io({ CT_BASE_URL_CORE: "https://api.example.test" }, okFetch);

    const code = await runCli(["run", path], cli);

    expect(code).toBe(2);
    expect(err.join("\n")).toContain("Manifest failed validation");
  });

  it("exits 2 rather than reporting a vacuous pass when nothing is selected", async () => {
    const path = await writeManifest(directory, {
      testCases: [{
        id: "case-1",
        endpointId: "endpoint-1",
        name: "disabled",
        enabled: false,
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
    });
    const { cli, err } = io({ CT_BASE_URL_CORE: "https://api.example.test" }, okFetch);

    const code = await runCli(["run", path], cli);

    expect(code).toBe(2);
    expect(err.join("\n")).toContain("No enabled test cases");
  });

  it("writes requested report artifacts to the output directory", async () => {
    const path = await writeManifest(directory);
    const outputDir = join(directory, "artifacts");
    const { cli, out } = io({ CT_BASE_URL_CORE: "https://api.example.test" }, okFetch);

    const code = await runCli(
      ["run", path, "--reporter", "junit,json", "--out", outputDir],
      cli
    );

    expect(code).toBe(0);
    const written = out.filter((line) => line.includes("report written"));
    expect(written).toHaveLength(2);
    const junitPath = written.find((line) => line.endsWith(".xml"))?.split("report written: ")[1];
    expect(junitPath).toBeDefined();
    expect(await readFile(junitPath!, "utf8")).toContain("<testsuite");
  });

  it("prints help and exits 2 without arguments", async () => {
    const { cli, err } = io({}, okFetch);

    const code = await runCli([], cli);

    expect(code).toBe(2);
    expect(err.join("\n")).toContain("Usage:");
  });

  it("never sends a request when configuration is incomplete", async () => {
    const path = await writeManifest(directory);
    const fetchSpy = vi.fn(okFetch);
    const { cli } = io({}, fetchSpy as unknown as typeof fetch);

    await runCli(["run", path], cli);

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("runCli mock", () => {
  it("serves documented responses over HTTP and shuts down cleanly", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ct-mock-"));
    const path = await writeManifest(directory, {
      endpoints: [{
        id: "endpoint-1",
        backendId: "backend-1",
        name: "Health",
        method: "GET" as const,
        path: "/health",
        parameters: [],
        responses: [{
          status: "200",
          contentType: "application/json",
          schema: {
            type: "object",
            required: ["status"],
            properties: { status: { type: "string" } },
          },
        }],
      }],
    });

    let serverUrl = "";
    let release: () => void = () => {};
    const shutdown = new Promise<void>((resolve) => { release = resolve; });
    const { cli, out, err } = io({}, undefined);

    const finished = runCli(["mock", path, "--port", "0"], {
      ...cli,
      waitForShutdown: () => shutdown,
    });

    await vi.waitFor(() => {
      const line = out.find((entry) => entry.includes("listening on"));
      expect(line, `stderr: ${err.join(" | ")}`).toBeDefined();
      serverUrl = line!.split("listening on ")[1];
    });

    const response = await fetch(`${serverUrl}/health`);
    expect(response.status).toBe(200);
    // The portable format strips value-bearing evidence, so the mock returns a
    // type-correct synthesized value rather than a documented example.
    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["status"]);
    expect(typeof body.status).toBe("string");

    const missing = await fetch(`${serverUrl}/absent`);
    expect(missing.status).toBe(404);

    release();
    expect(await finished).toBe(0);
  });
});

describe("runCli quarantine gate", () => {
  it("exits 0 when the only failure is quarantined, and says so", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ct-quar-"));
    const path = await writeManifest(directory, {
      quarantine: [{
        testCaseId: "case-1",
        reason: "intermittent timeout",
        quarantinedAt: "2026-07-30T00:00:00.000Z",
      }],
    } as never);
    const failing = (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch;
    const { cli, out } = io({ CT_BASE_URL_CORE: "https://api.example.test" }, failing);

    const code = await runCli(["run", path], cli);

    expect(code).toBe(0);
    expect(out.join("\n")).toContain("quarantined failure(s) excluded");
  });

  it("still exits 1 when an unquarantined case fails", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ct-quar2-"));
    const path = await writeManifest(directory, {
      quarantine: [{
        testCaseId: "some-other-case",
        reason: "x",
        quarantinedAt: "2026-07-30T00:00:00.000Z",
      }],
    } as never);
    const failing = (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch;
    const { cli } = io({ CT_BASE_URL_CORE: "https://api.example.test" }, failing);

    expect(await runCli(["run", path], cli)).toBe(1);
  });
});
