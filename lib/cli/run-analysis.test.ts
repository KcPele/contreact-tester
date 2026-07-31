import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  digestTestingProjectContent,
  manifestContent,
} from "@/lib/testing/project-manifest/canonical";
import type { TestingProjectManifest } from "@/lib/testing/project-manifest";
import type { ApiTestCase } from "@/lib/testing/types";
import { runCli } from "./main";
import type { CliEnvironment } from "./runtime-config";

/**
 * The Phase 6 additions exercised through the real command surface, because a
 * threshold that never reaches the exit code is not a gate.
 */

async function writeManifest(
  directory: string,
  overrides: Partial<TestingProjectManifest> = {}
): Promise<string> {
  const base = {
    schemaVersion: 1 as const,
    generatedBy: { name: "test", version: "1.0.0", generatedAt: "2026-01-01T00:00:00.000Z" },
    backend: { id: "backend-1", name: "Core", baseUrlReference: "core" },
    endpoints: [
      {
        id: "endpoint-1",
        backendId: "backend-1",
        name: "Health",
        method: "GET" as const,
        path: "/health",
        parameters: [],
        responses: [
          {
            status: "200",
            contentType: "application/json",
            schema: { type: "object", properties: { status: { type: "string" } } },
          },
        ],
      },
    ],
    testCases: [
      {
        id: "case-1",
        endpointId: "endpoint-1",
        name: "health returns 200",
        enabled: true,
        requestVariant: "default",
        source: "manual",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        assertions: [
          {
            id: "a-1",
            kind: "status-equals",
            label: "status is 200",
            enabled: true,
            config: { status: 200 },
          },
        ],
      } as ApiTestCase,
    ],
    suites: [],
    workflows: [],
    environments: [],
    dataTables: [],
    ...overrides,
  };
  const contentDigest = await digestTestingProjectContent(manifestContent(base));
  const path = join(directory, "project.json");
  await writeFile(path, JSON.stringify({ ...base, contentDigest }), "utf8");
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

const environment = { CT_BASE_URL_CORE: "https://api.example.test" };

const okFetch = (async () =>
  new Response(JSON.stringify({ status: "ok" }), {
    status: 200,
    headers: { "content-type": "application/json" },
  })) as unknown as typeof fetch;

describe("run thresholds in CI", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "ct-analysis-"));
  });

  it("fails the build when a threshold is breached even though every case passed", async () => {
    const path = await writeManifest(directory, {
      aggregateAssertions: [
        {
          id: "threshold-1",
          kind: "run-duration-under",
          label: "Run under 1ms",
          enabled: true,
          config: { maxMs: 1 },
        },
      ],
    });
    const { cli, out } = io(environment, okFetch);

    const code = await runCli(["run", path], cli);

    expect(out.join("\n")).toContain("1/1 passed");
    expect(out.join("\n")).toContain("Run thresholds");
    expect(code).toBe(1);
  });

  it("passes when the thresholds hold", async () => {
    const path = await writeManifest(directory, {
      aggregateAssertions: [
        {
          id: "threshold-1",
          kind: "pass-rate-at-least",
          label: "All green",
          enabled: true,
          config: { basisPoints: 10_000 },
        },
      ],
    });
    const { cli, out } = io(environment, okFetch);

    expect(await runCli(["run", path], cli)).toBe(0);
    expect(out.join("\n")).toContain("PASS  All green");
  });

  it("does not fail on a threshold it could not measure", async () => {
    const path = await writeManifest(directory, {
      aggregateAssertions: [
        {
          id: "threshold-1",
          kind: "undocumented-findings-at-most",
          label: "Nothing undocumented",
          enabled: true,
          config: { count: 0 },
        },
      ],
    });
    // Everything the endpoint documents is honoured, so there is a measurement
    // and it is zero — the distinct "not measured" case is covered in the unit
    // tests for the evaluator itself.
    const { cli } = io(environment, okFetch);
    expect(await runCli(["run", path], cli)).toBe(0);
  });
});

describe("undocumented behaviour in CI", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "ct-undocumented-"));
  });

  it("reports a field the spec never documented and can gate on it", async () => {
    const path = await writeManifest(directory, {
      aggregateAssertions: [
        {
          id: "threshold-1",
          kind: "undocumented-findings-at-most",
          label: "Nothing undocumented",
          enabled: true,
          config: { count: 0 },
        },
      ],
    });
    const drifted = (async () =>
      new Response(JSON.stringify({ status: "ok", internalDebug: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;
    const { cli, out } = io(environment, drifted);

    const code = await runCli(["run", path], cli);

    expect(out.join("\n")).toContain("internalDebug");
    expect(code).toBe(1);
  });
});

describe("shrinking in CI", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "ct-shrink-"));
  });

  it("minimises a failing request only when asked", async () => {
    const path = await writeManifest(directory, {
      endpoints: [
        {
          id: "endpoint-1",
          backendId: "backend-1",
          name: "Search",
          method: "GET" as const,
          path: "/search",
          parameters: [],
          responses: [{ status: "200" }],
        },
      ],
    });
    const failing = (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch;

    const withoutShrink = io(environment, failing);
    expect(await runCli(["run", path], withoutShrink.cli)).toBe(1);
    expect(withoutShrink.out.join("\n")).not.toContain("Minimised failures");

    const withShrink = io(environment, failing);
    expect(await runCli(["run", path, "--shrink"], withShrink.cli)).toBe(1);
    expect(withShrink.out.join("\n")).toContain("Minimised failures");
  });
});

describe("the spec quality gate", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "ct-lint-"));
  });

  it("scores a project and passes without a minimum", async () => {
    const path = await writeManifest(directory);
    const { cli, out } = io(environment);

    expect(await runCli(["lint", path], cli)).toBe(0);
    expect(out.join("\n")).toContain("Spec quality");
  });

  it("fails below a requested minimum score", async () => {
    const path = await writeManifest(directory);
    const { cli, out } = io(environment);

    expect(await runCli(["lint", path, "--min-score", "99"], cli)).toBe(1);
    expect(out.join("\n")).toContain("FAIL");
  });

  it("fails on an error-level finding regardless of score", async () => {
    const path = await writeManifest(directory, {
      endpoints: [
        {
          id: "endpoint-1",
          backendId: "backend-1",
          name: "Health",
          method: "GET" as const,
          path: "/health",
          parameters: [],
          responses: [],
        },
      ],
    });
    const { cli, out } = io(environment);

    expect(await runCli(["lint", path, "--fail-on-error"], cli)).toBe(1);
    expect(out.join("\n")).toContain("error-level finding");
  });

  it("needs no base URL, because linting sends no request", async () => {
    const path = await writeManifest(directory);
    const { cli } = io({});
    expect(await runCli(["lint", path], cli)).toBe(0);
  });
});
