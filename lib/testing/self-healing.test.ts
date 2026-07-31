import { describe, expect, it } from "vitest";
import {
  applyHealingProposals,
  describeHealingDiff,
  proposeHealingChanges,
} from "./self-healing";
import type { ApiTestCase, ApiTestRun, DeclarativeApiAssertion } from "./types";

const timestamp = "2026-07-31T00:00:00.000Z";

function assertion(
  overrides: Partial<DeclarativeApiAssertion> = {}
): DeclarativeApiAssertion {
  return {
    id: "a-1",
    kind: "body-path-equals",
    label: "total is 10",
    enabled: true,
    config: { path: "total", value: 10 },
    ...overrides,
  } as DeclarativeApiAssertion;
}

function testCase(assertions: DeclarativeApiAssertion[] = [assertion()]): ApiTestCase {
  return {
    id: "case-1",
    endpointId: "endpoint-1",
    name: "totals are right",
    enabled: true,
    requestVariant: "default",
    assertions,
    source: "manual",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function run(id: string, actual: unknown, assertionId = "a-1"): ApiTestRun {
  return {
    id,
    backendId: "backend-1",
    name: id,
    trigger: "manual",
    status: "failed",
    startedAt: timestamp,
    completedAt: timestamp,
    total: 1,
    passed: 0,
    failed: 1,
    errors: 0,
    skipped: 0,
    results: [
      {
        id: `result-${id}`,
        testCaseId: "case-1",
        endpointId: "endpoint-1",
        testCaseName: "totals are right",
        status: "failed",
        startedAt: timestamp,
        completedAt: timestamp,
        durationMs: 5,
        assertionResults: [
          {
            assertionId,
            label: "total is 10",
            kind: "body-path-equals",
            passed: false,
            expected: 10,
            actual,
            message: "mismatch",
          },
        ],
      },
    ],
  };
}

describe("proposals", () => {
  it("adopts a value that repeated across runs, with high confidence", () => {
    const report = proposeHealingChanges({
      runs: [run("r-3", 12), run("r-2", 12), run("r-1", 12)],
      testCases: [testCase()],
    });
    expect(report.proposals).toHaveLength(1);
    expect(report.proposals[0]).toMatchObject({
      confidence: "high",
      consistentRuns: 3,
      observedRuns: 3,
    });
    expect(report.proposals[0].proposed.config).toEqual({ path: "total", value: 12 });
  });

  it("labels a one-off as low confidence rather than hiding it", () => {
    const report = proposeHealingChanges({
      runs: [run("r-1", 12)],
      testCases: [testCase()],
    });
    expect(report.proposals[0].confidence).toBe("low");
    expect(report.proposals[0].reason).toContain("Seen once");
  });

  it("proposes nothing when every run disagreed", () => {
    // A different value every time is a flaky test. Adopting any of them would
    // bake the flake into the expectation.
    const report = proposeHealingChanges({
      runs: [run("r-3", 12), run("r-2", 13), run("r-1", 14)],
      testCases: [testCase()],
    });
    expect(report.proposals).toEqual([]);
    expect(report.unstable).toBe(1);
  });

  it("prefers the newest value when history is mixed but recent runs agree", () => {
    const report = proposeHealingChanges({
      runs: [run("r-3", 12), run("r-2", 12), run("r-1", 9)],
      testCases: [testCase()],
    });
    expect(report.proposals[0].proposed.config).toEqual({ path: "total", value: 12 });
    expect(report.proposals[0]).toMatchObject({ consistentRuns: 2, observedRuns: 3 });
  });

  it("only considers the recent window", () => {
    const report = proposeHealingChanges({
      runs: [run("r-2", 12), run("r-1", 99)],
      testCases: [testCase()],
      window: 1,
    });
    expect(report.proposals[0]).toMatchObject({ observedRuns: 1, consistentRuns: 1 });
  });

  it("ignores a passing assertion and one with nothing to adopt", () => {
    const passing = run("r-1", 12);
    passing.results[0].assertionResults[0].passed = true;
    expect(
      proposeHealingChanges({ runs: [passing], testCases: [testCase()] }).proposals
    ).toEqual([]);

    const noActual = run("r-2", undefined);
    expect(
      proposeHealingChanges({ runs: [noActual], testCases: [testCase()] }).proposals
    ).toEqual([]);
  });

  it("counts an assertion kind with nothing to promote as unsupported", () => {
    const unique = testCase([
      assertion({ id: "a-1", kind: "array-unique", config: { path: "items" } }),
    ]);
    const report = proposeHealingChanges({ runs: [run("r-1", [1, 1])], testCases: [unique] });
    expect(report.proposals).toEqual([]);
    expect(report.unsupported).toBe(1);
  });

  it("produces a readable diff", () => {
    const report = proposeHealingChanges({
      runs: [run("r-1", 12)],
      testCases: [testCase()],
    });
    expect(describeHealingDiff(report.proposals[0])).toEqual({
      before: '{"path":"total","value":10}',
      after: '{"path":"total","value":12}',
    });
  });
});

describe("applying", () => {
  it("applies only the selected proposals", () => {
    const cases = [testCase()];
    const report = proposeHealingChanges({ runs: [run("r-1", 12)], testCases: cases });
    const none = applyHealingProposals(cases, report.proposals, new Set());
    expect(none.applied).toBe(0);
    expect(none.cases[0]).toBe(cases[0]);

    const applied = applyHealingProposals(
      cases,
      report.proposals,
      new Set([report.proposals[0].id]),
      { now: "2026-08-01T00:00:00.000Z" }
    );
    expect(applied.applied).toBe(1);
    expect(applied.cases[0].assertions[0]).toMatchObject({
      config: { path: "total", value: 12 },
    });
    expect(applied.cases[0].updatedAt).toBe("2026-08-01T00:00:00.000Z");
  });

  it("skips a proposal whose assertion was edited since it was computed", () => {
    const cases = [testCase()];
    const report = proposeHealingChanges({ runs: [run("r-1", 12)], testCases: cases });
    const edited = [testCase([assertion({ config: { path: "total", value: 99 } })])];
    const applied = applyHealingProposals(
      edited,
      report.proposals,
      new Set([report.proposals[0].id])
    );
    expect(applied.applied).toBe(0);
    expect(applied.skipped).toBe(1);
    expect(applied.cases[0].assertions[0]).toMatchObject({
      config: { path: "total", value: 99 },
    });
  });
});
