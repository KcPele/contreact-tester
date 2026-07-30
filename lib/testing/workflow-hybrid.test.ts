import { describe, expect, it, test, vi } from "vitest";
import { applyContractExtractions } from "./contract-extraction";
import type { ContractCallOutcome, ContractTestCase } from "./contract-types";
import type { RequestExecutor } from "./case-runner";
import type { ApiTestCase, TestCaseRunResult } from "./types";
import { runTestWorkflow, type WorkflowCase } from "./workflow";
import { buildWorkflowPlan } from "./workflow-plan";

let counter = 0;
const dependencies = {
  createId: () => `id-${(counter += 1)}`,
  now: () => new Date(1_700_000_000_000 + counter * 10),
};

function httpCase(id: string, expectedStatus = 200): ApiTestCase {
  return {
    id,
    endpointId: "endpoint-1",
    name: id,
    enabled: true,
    requestVariant: "default",
    source: "manual",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    assertions: [{
      id: `${id}-a`,
      kind: "status-equals",
      label: `status ${expectedStatus}`,
      enabled: true,
      config: { status: expectedStatus },
    }],
  } as ApiTestCase;
}

function contractCase(id: string): ContractTestCase {
  return {
    id,
    contractId: "c-1",
    name: id,
    enabled: true,
    functionSignature: "mint(address)",
    inputs: {},
    arrayCounts: {},
    mode: "write",
    caller: { kind: "connected-wallet" },
    blockTag: "latest",
    assertions: [],
    source: "manual",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function responder(status: number): RequestExecutor {
  return async () => ({
    request: { method: "GET", url: "https://api.test/x", headers: {} },
    response: { status, headers: {}, body: {}, bodyBytes: 2, durationMs: 1 },
  });
}

function contractResult(overrides: Partial<TestCaseRunResult> = {}): TestCaseRunResult {
  return {
    id: "r-contract",
    testCaseId: "ct-1",
    endpointId: "c-1",
    testCaseName: "mint",
    status: "passed",
    startedAt: "2026-01-01T00:00:00.000Z",
    completedAt: "2026-01-01T00:00:01.000Z",
    durationMs: 1_000,
    assertionResults: [],
    ...overrides,
  };
}

const mintedOutcome: ContractCallOutcome = {
  mode: "write",
  receipt: {
    status: "success",
    gasUsed: 21_000n,
    confirmations: 1,
    logs: [{ address: "0xabc", name: "Minted", args: { tokenId: 42n, to: "0xdef" } }],
  },
} as ContractCallOutcome;

describe("hybrid workflow steps", () => {
  test("runs HTTP and contract steps in one ordered run with one report", async () => {
    const cases: WorkflowCase[] = [
      { phase: "test", testCase: httpCase("http-1") },
      { phase: "test", kind: "contract", contractId: "c-1", contractCase: contractCase("ct-1") },
      { phase: "test", testCase: httpCase("http-2") },
    ];

    const { run } = await runTestWorkflow(
      {
        backendId: "b-1",
        name: "hybrid",
        trigger: "manual",
        stopOnFailure: false,
        cases,
      },
      responder(200),
      dependencies,
      { executeContract: async () => ({ result: contractResult(), outcome: mintedOutcome }) }
    );

    expect(run.results.map((entry) => entry.testCaseName)).toEqual(["http-1", "mint", "http-2"]);
    expect(run.passed).toBe(3);
  });

  /**
   * The Phase 3 exit criterion in miniature: a contract write's event feeds a
   * later HTTP step through the shared variable scope.
   */
  test("a value decoded from a contract event reaches a later HTTP step", async () => {
    const seen: string[] = [];
    const executor: RequestExecutor = async (_input, context) => {
      seen.push(String(context.variables.tokenId?.value ?? "unset"));
      return {
        request: { method: "GET", url: "https://api.test/x", headers: {} },
        response: { status: 200, headers: {}, body: {}, bodyBytes: 2, durationMs: 1 },
      };
    };

    await runTestWorkflow(
      {
        backendId: "b-1",
        name: "hybrid",
        trigger: "manual",
        stopOnFailure: false,
        cases: [
          {
            phase: "test",
            kind: "contract",
            contractId: "c-1",
            contractCase: contractCase("ct-1"),
            extractions: [{
              id: "x-1",
              variable: "tokenId",
              source: { kind: "contract-event", name: "Minted", arg: "tokenId" },
            }],
          },
          { phase: "test", testCase: httpCase("after") },
        ],
      },
      executor,
      dependencies,
      { executeContract: async () => ({ result: contractResult(), outcome: mintedOutcome }) }
    );

    expect(seen).toEqual(["42"]);
  });

  test("a contract step without an executor errors instead of silently passing", async () => {
    const { run } = await runTestWorkflow(
      {
        backendId: "b-1",
        name: "hybrid",
        trigger: "manual",
        stopOnFailure: false,
        cases: [{
          phase: "test", kind: "contract", contractId: "c-1", contractCase: contractCase("ct-1"),
        }],
      },
      responder(200),
      dependencies
    );

    expect(run.results[0].status).toBe("error");
    expect(run.results[0].error).toContain("no contract executor");
  });

  test("a failed extraction fails its step rather than surfacing later", async () => {
    const { run } = await runTestWorkflow(
      {
        backendId: "b-1",
        name: "hybrid",
        trigger: "manual",
        stopOnFailure: false,
        cases: [{
          phase: "test",
          kind: "contract",
          contractId: "c-1",
          contractCase: contractCase("ct-1"),
          extractions: [{
            id: "x-1",
            variable: "missing",
            source: { kind: "contract-event", name: "Absent", arg: "id" },
          }],
        }],
      },
      responder(200),
      dependencies,
      { executeContract: async () => ({ result: contractResult(), outcome: mintedOutcome }) }
    );

    expect(run.results[0].status).toBe("failed");
    expect(run.failed).toBe(1);
  });

  test("a failing contract step stops the run when stop-on-failure is set", async () => {
    const { run } = await runTestWorkflow(
      {
        backendId: "b-1",
        name: "hybrid",
        trigger: "manual",
        stopOnFailure: true,
        cases: [
          { phase: "test", kind: "contract", contractId: "c-1", contractCase: contractCase("ct-1") },
          { phase: "test", testCase: httpCase("never-runs") },
        ],
      },
      responder(200),
      dependencies,
      { executeContract: async () => ({ result: contractResult({ status: "failed" }) }) }
    );

    expect(run.results[1].status).toBe("skipped");
  });
});

describe("poll steps", () => {
  test("stops as soon as the case passes", async () => {
    const execute = vi.fn(responder(200));

    const { run } = await runTestWorkflow(
      {
        backendId: "b-1",
        name: "poll",
        trigger: "manual",
        stopOnFailure: false,
        cases: [{
          phase: "test", kind: "poll", testCase: httpCase("settles"),
          timeoutMs: 1_000, intervalMs: 1,
        }],
      },
      execute,
      dependencies
    );

    expect(execute).toHaveBeenCalledTimes(1);
    expect(run.results[0].status).toBe("passed");
    expect(run.results[0].attemptCount).toBe(1);
  });

  test("retries until the backend catches up", async () => {
    let calls = 0;
    const execute: RequestExecutor = async () => {
      calls += 1;
      return {
        request: { method: "GET", url: "https://api.test/x", headers: {} },
        response: {
          status: calls < 3 ? 404 : 200,
          headers: {}, body: {}, bodyBytes: 2, durationMs: 1,
        },
      };
    };

    const { run } = await runTestWorkflow(
      {
        backendId: "b-1",
        name: "poll",
        trigger: "manual",
        stopOnFailure: false,
        cases: [{
          phase: "test", kind: "poll", testCase: httpCase("eventually"),
          timeoutMs: 1_000, intervalMs: 1,
        }],
      },
      execute,
      dependencies
    );

    expect(calls).toBe(3);
    expect(run.results[0].status).toBe("passed");
    expect(run.results[0].attemptCount).toBe(3);
  });

  test("gives up at the deadline and says so", async () => {
    const { run } = await runTestWorkflow(
      {
        backendId: "b-1",
        name: "poll",
        trigger: "manual",
        stopOnFailure: false,
        cases: [{
          phase: "test", kind: "poll", testCase: httpCase("never"),
          timeoutMs: 5, intervalMs: 1,
        }],
      },
      responder(500),
      dependencies
    );

    expect(run.results[0].status).toBe("failed");
    expect(run.results[0].error).toMatch(/attempts|within/);
  });
});

describe("applyContractExtractions", () => {
  test("normalises chain values so no bigint enters the variable scope", () => {
    const { context } = applyContractExtractions({}, mintedOutcome, [
      { id: "x", variable: "gas", source: { kind: "contract-receipt", field: "gasUsed" } },
    ]);

    expect(context.gas.value).toBe("21000");
  });

  test("explains that events need write mode when a simulation produced none", () => {
    const { results } = applyContractExtractions(
      {},
      { mode: "simulate", returnValue: 1n } as ContractCallOutcome,
      [{ id: "x", variable: "v", source: { kind: "contract-event", name: "Minted", arg: "tokenId" } }]
    );

    expect(results[0].success).toBe(false);
    if (results[0].success) return;
    expect(results[0].message).toContain("write mode");
  });

  test("reads a decoded return value by path", () => {
    const { context } = applyContractExtractions(
      {},
      { mode: "read", returnValue: { owner: "0xabc" } } as ContractCallOutcome,
      [{ id: "x", variable: "owner", source: { kind: "contract-return", path: "owner" } }]
    );

    expect(context.owner.value).toBe("0xabc");
  });

  test("redacts a secret variable's display value", () => {
    const { context } = applyContractExtractions(
      {},
      { mode: "read", returnValue: "0xsecret" } as ContractCallOutcome,
      [{ id: "x", variable: "key", secret: true, source: { kind: "contract-return" } }]
    );

    expect(context.key.displayValue).toBe("«redacted»");
    expect(context.key.secret).toBe(true);
  });
});

describe("buildWorkflowPlan — hybrid steps", () => {
  const endpoint = {
    id: "endpoint-1", name: "e", method: "GET", url: "/x", body: "", backendId: "b-1",
  } as never;

  function definition(steps: unknown[]) {
    return {
      id: "w-1",
      backendId: "b-1",
      name: "hybrid",
      enabled: true,
      stopOnFailure: false,
      steps,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    } as never;
  }

  const baseStep = {
    phase: "test", enabled: true, safeAfterCancellation: false,
    extractions: [], conditions: [],
  };

  it("emits contract and poll cases in the authored order", () => {
    const plan = buildWorkflowPlan({
      backendId: "b-1",
      workflow: definition([
        { ...baseStep, id: "s-1", testCaseId: "http-1" },
        { ...baseStep, id: "s-2", testCaseId: "ct-1", kind: "contract", contractId: "c-1" },
        { ...baseStep, id: "s-3", testCaseId: "http-1", kind: "poll", poll: { timeoutMs: 5_000, intervalMs: 500 } },
      ]),
      testCases: [httpCase("http-1")],
      endpoints: [endpoint],
      environments: [],
      dataTables: [],
      runtimeSecrets: {},
      contractTestCases: [contractCase("ct-1")],
    });

    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const cases = plan.input.iterations![0].cases;
    expect(cases.map((entry) => entry.kind ?? "http")).toEqual(["http", "contract", "poll"]);
    expect(cases[2]).toMatchObject({ timeoutMs: 5_000, intervalMs: 500 });
  });

  it("reports a contract step whose case is missing", () => {
    const plan = buildWorkflowPlan({
      backendId: "b-1",
      workflow: definition([
        { ...baseStep, id: "s-1", testCaseId: "absent", kind: "contract", contractId: "c-1" },
      ]),
      testCases: [],
      endpoints: [endpoint],
      environments: [],
      dataTables: [],
      runtimeSecrets: {},
      contractTestCases: [],
    });

    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.errors[0]).toContain("missing contract test case");
  });

  it("does not require an endpoint for a contract step", () => {
    const plan = buildWorkflowPlan({
      backendId: "b-1",
      workflow: definition([
        { ...baseStep, id: "s-1", testCaseId: "ct-1", kind: "contract", contractId: "c-1" },
      ]),
      testCases: [],
      endpoints: [],
      environments: [],
      dataTables: [],
      runtimeSecrets: {},
      contractTestCases: [contractCase("ct-1")],
    });

    expect(plan.ok).toBe(true);
  });
});
