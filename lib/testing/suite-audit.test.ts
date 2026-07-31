import { describe, expect, it } from "vitest";
import { auditSuite, countAuditFindings, type SuiteAuditFindingKind } from "./suite-audit";
import type { ApiTestCase, ApiTestRun, DeclarativeApiAssertion } from "./types";

const now = new Date("2026-07-31T00:00:00.000Z");
const created = "2026-01-01T00:00:00.000Z";

function assertion(
  overrides: Partial<DeclarativeApiAssertion> = {}
): DeclarativeApiAssertion {
  return {
    id: "a-1",
    kind: "status-equals",
    label: "status 200",
    enabled: true,
    config: { status: 200 },
    ...overrides,
  } as DeclarativeApiAssertion;
}

function testCase(
  id: string,
  overrides: Partial<ApiTestCase> = {}
): ApiTestCase {
  return {
    id,
    endpointId: "endpoint-1",
    name: `case ${id}`,
    enabled: true,
    requestVariant: "default",
    assertions: [assertion()],
    source: "manual",
    createdAt: created,
    updatedAt: created,
    ...overrides,
  };
}

function run(
  id: string,
  input: { caseId: string; status: "passed" | "failed"; at: string }
): ApiTestRun {
  return {
    id,
    backendId: "backend-1",
    name: id,
    trigger: "manual",
    status: input.status,
    startedAt: input.at,
    completedAt: input.at,
    total: 1,
    passed: input.status === "passed" ? 1 : 0,
    failed: input.status === "failed" ? 1 : 0,
    errors: 0,
    skipped: 0,
    results: [
      {
        id: `result-${id}`,
        testCaseId: input.caseId,
        endpointId: "endpoint-1",
        testCaseName: `case ${input.caseId}`,
        status: input.status,
        startedAt: input.at,
        completedAt: input.at,
        durationMs: 5,
        assertionResults: [],
      },
    ],
  };
}

function kinds(findings: { kind: SuiteAuditFindingKind }[]): SuiteAuditFindingKind[] {
  return findings.map((finding) => finding.kind);
}

describe("what the audit surfaces", () => {
  it("flags a case that never ran", () => {
    const report = auditSuite({ testCases: [testCase("c-1")], runs: [], now });
    expect(kinds(report.findings)).toContain("never-run");
  });

  it("flags a case that has never failed, but only with enough history", () => {
    const recent = "2026-07-30T00:00:00.000Z";
    const few = auditSuite({
      testCases: [testCase("c-1")],
      runs: [run("r-1", { caseId: "c-1", status: "passed", at: recent })],
      now,
    });
    expect(kinds(few.findings)).not.toContain("never-failed");

    const many = auditSuite({
      testCases: [testCase("c-1")],
      runs: Array.from({ length: 10 }, (_, index) =>
        run(`r-${index}`, { caseId: "c-1", status: "passed", at: recent })
      ),
      now,
    });
    expect(kinds(many.findings)).toContain("never-failed");
  });

  it("does not flag a case that has failed at least once", () => {
    const recent = "2026-07-30T00:00:00.000Z";
    const report = auditSuite({
      testCases: [testCase("c-1")],
      runs: [
        ...Array.from({ length: 9 }, (_, index) =>
          run(`r-${index}`, { caseId: "c-1", status: "passed", at: recent })
        ),
        run("r-fail", { caseId: "c-1", status: "failed", at: recent }),
      ],
      now,
    });
    expect(kinds(report.findings)).not.toContain("never-failed");
  });

  it("flags a case that has not run recently", () => {
    const report = auditSuite({
      testCases: [testCase("c-1")],
      runs: [run("r-1", { caseId: "c-1", status: "passed", at: "2026-05-01T00:00:00.000Z" })],
      now,
    });
    expect(kinds(report.findings)).toContain("stale");
  });

  it("flags a case that checks nothing, and one that checks only shape", () => {
    const empty = auditSuite({
      testCases: [testCase("c-1", { assertions: [] })],
      runs: [],
      now,
    });
    expect(kinds(empty.findings)).toContain("no-assertions");

    const weak = auditSuite({ testCases: [testCase("c-1")], runs: [], now });
    expect(kinds(weak.findings)).toContain("assertion-free-coverage");

    const strong = auditSuite({
      testCases: [
        testCase("c-1", {
          assertions: [
            assertion(),
            assertion({ id: "a-2", kind: "body-path-equals", config: { path: "id", value: 1 } }),
          ],
        }),
      ],
      runs: [],
      now,
    });
    expect(kinds(strong.findings)).not.toContain("assertion-free-coverage");
  });

  it("flags a disabled case and stops there", () => {
    const report = auditSuite({
      testCases: [testCase("c-1", { enabled: false })],
      runs: [],
      now,
    });
    expect(kinds(report.findings)).toEqual(["disabled"]);
  });

  it("flags a forgotten quarantine and reports nothing else about it", () => {
    const report = auditSuite({
      testCases: [testCase("c-1")],
      runs: [],
      quarantine: [
        {
          testCaseId: "c-1",
          reason: "flaky under load",
          quarantinedAt: "2026-06-01T00:00:00.000Z",
        },
      ],
      now,
    });
    expect(kinds(report.findings)).toEqual(["long-quarantined"]);
    expect(report.findings[0].detail).toContain("flaky under load");
  });

  it("does not flag a recent quarantine", () => {
    const report = auditSuite({
      testCases: [testCase("c-1")],
      runs: [],
      quarantine: [
        {
          testCaseId: "c-1",
          reason: "under investigation",
          quarantinedAt: "2026-07-29T00:00:00.000Z",
        },
      ],
      now,
    });
    expect(kinds(report.findings)).not.toContain("long-quarantined");
  });
});

describe("honesty about its own basis", () => {
  it("reports whether there was enough history to judge", () => {
    expect(auditSuite({ testCases: [], runs: [], now }).sufficientHistory).toBe(false);
    expect(
      auditSuite({
        testCases: [],
        runs: Array.from({ length: 10 }, (_, index) =>
          run(`r-${index}`, { caseId: "c-1", status: "passed", at: created })
        ),
        now,
      }).sufficientHistory
    ).toBe(true);
  });

  it("counts findings by kind", () => {
    const report = auditSuite({
      testCases: [testCase("c-1"), testCase("c-2", { enabled: false })],
      runs: [],
      now,
    });
    const counts = countAuditFindings(report);
    expect(counts.disabled).toBe(1);
    expect(counts["never-run"]).toBe(1);
    expect(report.reviewedCases).toBe(2);
  });

  it("is deterministic", () => {
    const input = {
      testCases: [testCase("c-2"), testCase("c-1")],
      runs: [],
      now,
    };
    expect(auditSuite(input)).toEqual(auditSuite(input));
    expect(auditSuite(input).findings[0].testCaseId).toBe("c-1");
  });
});
