import type { ApiTestCase, ApiTestRun } from "@/lib/testing/types";
import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import { runTestBatch } from "@/lib/testing/runner";
import { createNodeRequestExecutor } from "./node-request-executor";
import { portableEndpointToConfig } from "./portable-endpoint";
import type { MutualTlsMaterial } from "@/lib/testing/credential-vault";

export type SelectCasesResult =
  | { ok: true; cases: ApiTestCase[]; suiteName?: string; stopOnFailure: boolean }
  | { ok: false; message: string };

/**
 * Chooses which cases a headless run executes.
 *
 * Suite membership order is authoritative when a suite is named, matching the
 * browser's ordered execution. Without a suite, every enabled case runs in the
 * manifest's canonical order so a run is reproducible from the file alone.
 */
export function selectCases(
  content: TestingProjectContent,
  options: { suiteId?: string; stopOnFailure: boolean }
): SelectCasesResult {
  if (options.suiteId === undefined) {
    return {
      ok: true,
      cases: content.testCases.filter((testCase) => testCase.enabled),
      stopOnFailure: options.stopOnFailure,
    };
  }

  const suite = content.suites.find((entry) => entry.id === options.suiteId);
  if (!suite) {
    const available = content.suites.map((entry) => entry.id).join(", ") || "none";
    return {
      ok: false,
      message: `Suite "${options.suiteId}" is not in this manifest. Available: ${available}`,
    };
  }

  const byId = new Map(content.testCases.map((testCase) => [testCase.id, testCase]));
  const cases: ApiTestCase[] = [];
  for (const id of suite.testCaseIds) {
    const testCase = byId.get(id);
    if (testCase?.enabled) cases.push(testCase);
  }
  return {
    ok: true,
    cases,
    suiteName: suite.name,
    stopOnFailure: suite.stopOnFailure || options.stopOnFailure,
  };
}

/**
 * Exposes the executor so a performance profile can drive it directly.
 *
 * The profile runs the same cases through the same executor as an ordinary
 * run — a separate "performance path" would measure a request nobody makes.
 */
export function createProjectExecutor(input: {
  content: TestingProjectContent;
  baseUrl: string;
  token?: string;
  secretValues?: string[];
  fetchImplementation?: typeof fetch;
  mutualTls?: MutualTlsMaterial;
}) {
  const endpoints = new Map(
    input.content.endpoints.map((definition) => [
      definition.id,
      portableEndpointToConfig(definition),
    ])
  );
  return createNodeRequestExecutor({
    baseUrl: input.baseUrl,
    token: input.token,
    fetchImplementation: input.fetchImplementation,
    ...(input.mutualTls ? { mutualTls: input.mutualTls } : {}),
    source: (testCase) => {
      const endpoint = endpoints.get(testCase.endpointId);
      if (!endpoint) {
        throw new Error(`Endpoint "${testCase.endpointId}" is missing from the manifest.`);
      }
      return { testCase, endpoint, secretValues: input.secretValues };
    },
  });
}

export async function runProject(input: {
  content: TestingProjectContent;
  cases: readonly ApiTestCase[];
  baseUrl: string;
  token?: string;
  secretValues?: string[];
  name: string;
  suiteId?: string;
  stopOnFailure: boolean;
  timeoutMs: number;
  signal?: AbortSignal;
  fetchImplementation?: typeof fetch;
  /** Client certificate material when the target demands mTLS. */
  mutualTls?: MutualTlsMaterial;
}): Promise<ApiTestRun> {
  const endpoints = new Map(
    input.content.endpoints.map((definition) => [
      definition.id,
      portableEndpointToConfig(definition),
    ])
  );

  const execute = createNodeRequestExecutor({
    baseUrl: input.baseUrl,
    token: input.token,
    fetchImplementation: input.fetchImplementation,
    ...(input.mutualTls ? { mutualTls: input.mutualTls } : {}),
    source: (testCase) => {
      const endpoint = endpoints.get(testCase.endpointId);
      if (!endpoint) {
        throw new Error(`Endpoint "${testCase.endpointId}" is missing from the manifest.`);
      }
      return { testCase, endpoint, secretValues: input.secretValues };
    },
  });

  return runTestBatch(
    {
      backendId: input.content.backend.id,
      name: input.name,
      trigger: "ci",
      testCases: input.cases,
      stopOnFailure: input.stopOnFailure,
      suiteId: input.suiteId,
    },
    execute,
    undefined,
    { timeoutMs: input.timeoutMs, signal: input.signal }
  );
}
