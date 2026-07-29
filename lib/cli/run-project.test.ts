import { describe, expect, it, vi } from "vitest";
import type { ApiTestCase } from "@/lib/testing/types";
import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import { runTestBatch } from "@/lib/testing/runner";
import { runProject, selectCases } from "./run-project";

function testCase(id: string, overrides: Partial<ApiTestCase> = {}): ApiTestCase {
  return {
    id,
    endpointId: "endpoint-1",
    name: `case ${id}`,
    enabled: true,
    requestVariant: "default",
    source: "manual",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    assertions: [
      {
        id: `${id}-status`,
        kind: "status-equals",
        label: "status is 200",
        enabled: true,
        expected: 200,
      },
    ],
    ...overrides,
  } as ApiTestCase;
}

function content(overrides: Partial<TestingProjectContent> = {}): TestingProjectContent {
  return {
    backend: { id: "backend-1", name: "Core", baseUrlReference: "core" },
    endpoints: [
      {
        id: "endpoint-1",
        backendId: "backend-1",
        name: "Health",
        method: "GET",
        path: "/health",
        parameters: [],
        responses: [],
      },
    ],
    testCases: [testCase("case-1"), testCase("case-2")],
    suites: [],
    workflows: [],
    environments: [],
    dataTables: [],
    ...overrides,
  } as TestingProjectContent;
}

describe("selectCases", () => {
  it("runs every enabled case in manifest order when no suite is named", () => {
    const result = selectCases(
      content({ testCases: [testCase("a"), testCase("b", { enabled: false }), testCase("c")] }),
      { stopOnFailure: true }
    );

    expect(result.ok && result.cases.map((entry) => entry.id)).toEqual(["a", "c"]);
  });

  it("honours suite membership order over manifest order", () => {
    const result = selectCases(
      content({
        testCases: [testCase("a"), testCase("b")],
        suites: [{
          id: "suite-1",
          backendId: "backend-1",
          name: "Smoke",
          testCaseIds: ["b", "a"],
          stopOnFailure: false,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        }],
      }),
      { suiteId: "suite-1", stopOnFailure: false }
    );

    expect(result.ok && result.cases.map((entry) => entry.id)).toEqual(["b", "a"]);
    expect(result.ok && result.suiteName).toBe("Smoke");
  });

  it("skips disabled and unknown members of a suite", () => {
    const result = selectCases(
      content({
        testCases: [testCase("a", { enabled: false }), testCase("b")],
        suites: [{
          id: "suite-1",
          backendId: "backend-1",
          name: "Smoke",
          testCaseIds: ["a", "missing", "b"],
          stopOnFailure: false,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        }],
      }),
      { suiteId: "suite-1", stopOnFailure: false }
    );

    expect(result.ok && result.cases.map((entry) => entry.id)).toEqual(["b"]);
  });

  it("names the available suites when the requested one is absent", () => {
    const result = selectCases(content(), { suiteId: "nope", stopOnFailure: true });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain("nope");
  });

  it("lets a suite escalate stop-on-failure but never silently downgrade it", () => {
    const suites = [{
      id: "suite-1",
      backendId: "backend-1",
      name: "Smoke",
      testCaseIds: ["case-1"],
      stopOnFailure: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }];

    const result = selectCases(content({ suites }), {
      suiteId: "suite-1",
      stopOnFailure: false,
    });

    expect(result.ok && result.stopOnFailure).toBe(true);
  });
});

describe("runProject", () => {
  function okResponse() {
    return new Response(JSON.stringify({ status: "ok" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }

  it("executes cases against the resolved base URL and passes assertions", async () => {
    const fetchImplementation = vi.fn(async (url: string) => {
      expect(url).toContain("/health");
      return okResponse();
    });

    const run = await runProject({
      content: content(),
      cases: content().testCases,
      baseUrl: "https://api.example.test",
      name: "headless",
      stopOnFailure: true,
      timeoutMs: 5_000,
      fetchImplementation: fetchImplementation as unknown as typeof fetch,
    });

    expect(run.trigger).toBe("ci");
    expect(run.total).toBe(2);
    expect(run.passed).toBe(2);
    expect(fetchImplementation).toHaveBeenCalledTimes(2);
    expect(fetchImplementation.mock.calls.at(0)?.at(0)).toBe("https://api.example.test/health");
  });

  it("fails the run when the response violates an assertion", async () => {
    const run = await runProject({
      content: content(),
      cases: [testCase("case-1")],
      baseUrl: "https://api.example.test",
      name: "headless",
      stopOnFailure: true,
      timeoutMs: 5_000,
      fetchImplementation: (async () =>
        new Response("{}", { status: 500 })) as unknown as typeof fetch,
    });

    expect(run.failed).toBe(1);
    expect(run.passed).toBe(0);
  });

  it("errors clearly when a case points at an endpoint the manifest lacks", async () => {
    const run = await runProject({
      content: content(),
      cases: [testCase("orphan", { endpointId: "missing-endpoint" })],
      baseUrl: "https://api.example.test",
      name: "headless",
      stopOnFailure: true,
      timeoutMs: 5_000,
      fetchImplementation: (async () => okResponse()) as unknown as typeof fetch,
    });

    expect(run.errors).toBe(1);
    expect(run.results[0].error).toContain("missing-endpoint");
  });

  /**
   * The product's core claim is that a test behaves identically wherever it
   * runs. This pins that: given the same responses, the headless path and a
   * direct engine invocation must produce the same statuses in the same order.
   */
  it("produces results identical to a direct engine run given the same responses", async () => {
    const cases = [testCase("case-1"), testCase("case-2", {
      assertions: [{
        id: "case-2-status",
        kind: "status-equals",
        label: "status is 201",
        enabled: true,
        expected: 201,
      }],
    } as Partial<ApiTestCase>)];

    const headless = await runProject({
      content: content({ testCases: cases }),
      cases,
      baseUrl: "https://api.example.test",
      name: "headless",
      stopOnFailure: false,
      timeoutMs: 5_000,
      fetchImplementation: (async () => okResponse()) as unknown as typeof fetch,
    });

    const direct = await runTestBatch(
      {
        backendId: "backend-1",
        name: "direct",
        trigger: "manual",
        testCases: cases,
        stopOnFailure: false,
      },
      async () => ({
        request: {
          method: "GET",
          url: "https://api.example.test/health",
          headers: {},
        },
        response: {
          status: 200,
          headers: { "content-type": "application/json" },
          body: { status: "ok" },
          bodyBytes: 17,
          durationMs: 1,
        },
      }),
      undefined,
      { timeoutMs: 5_000 }
    );

    expect(headless.results.map((result) => [result.testCaseId, result.status]))
      .toEqual(direct.results.map((result) => [result.testCaseId, result.status]));
    expect([headless.passed, headless.failed]).toEqual([direct.passed, direct.failed]);
  });
});
