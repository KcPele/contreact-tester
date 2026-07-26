import { describe, expect, it } from "vitest";
import {
  parseCoverageAnalysisOutput,
  parseFailureAnalysisOutput,
} from "./analysis-output";

const citation = { kind: "assertion" as const, id: "assertion-a" };

describe("analysis output validation", () => {
  it("accepts facts, labeled hypotheses, and review-only proposals with known citations", () => {
    const result = parseFailureAnalysisOutput({
      runId: "run-a",
      facts: [{ statement: "The status assertion failed.", citations: [citation] }],
      hypotheses: [{
        statement: "The handler may be returning an internal error.", confidence: "medium",
        citations: [citation], uncertainties: ["No response body was shared."],
      }],
      proposals: [{
        kind: "implementation-check", title: "Inspect server logs", rationale: "Correlate the 500.",
        reviewOnly: true, targetEndpointId: "endpoint-a", targetTestIds: ["test-a"],
        targetSuiteIds: [], citations: [citation],
      }],
      warnings: [],
    }, {
      runId: "run-a",
      citations: [{ kind: "run", id: "run-a" }, citation,
        { kind: "endpoint", id: "endpoint-a" }, { kind: "test", id: "test-a" }],
    });
    expect(result.hypotheses[0].confidence).toBe("medium");
  });

  it("rejects hallucinated evidence IDs and pass/fail overrides", () => {
    const base = {
      runId: "run-a", facts: [], hypotheses: [], proposals: [], warnings: [],
    };
    expect(() => parseFailureAnalysisOutput({
      ...base,
      facts: [{ statement: "Invented", citations: [{ kind: "assertion", id: "missing" }] }],
    }, { runId: "run-a", citations: [citation] })).toThrow();
    expect(() => parseFailureAnalysisOutput({ ...base, status: "passed" }, {
      runId: "run-a", citations: [citation],
    })).toThrow();
    expect(() => parseFailureAnalysisOutput({
      ...base,
      facts: [{ statement: "Failed", citations: [citation] }],
      proposals: [{
        kind: "suite-change", title: "Change suite", rationale: "Review",
        reviewOnly: true, targetEndpointId: null, targetTestIds: [],
        targetSuiteIds: ["invented-suite"], citations: [citation],
      }],
    }, { runId: "run-a", citations: [citation] })).toThrow();
    for (const secret of [
      "Bearer abcdefghijk",
      "access_token=secret-value",
      "api_key: secret-value",
      "Set-Cookie: session-secret-value",
      "-----BEGIN OPENSSH PRIVATE KEY-----",
    ]) {
      expect(() => parseFailureAnalysisOutput({
        ...base,
        facts: [{ statement: secret, citations: [citation] }],
      }, { runId: "run-a", citations: [citation] })).toThrow();
    }
  });

  it("rejects coverage output that invents gaps, operations, tests, or suites", () => {
    expect(() => parseCoverageAnalysisOutput({
      backendId: "backend-a", summary: "Gap", facts: [], hypotheses: [],
      gaps: [{ gapId: "missing-gap", priority: "high", rationale: "Invented", operationIds: ["op-a"], testIds: [], suiteIds: [] }],
      proposals: [], warnings: [],
    }, {
      backendId: "backend-a",
      gaps: [{ gapId: "gap-a", operationCitationId: "op-a", testIds: [], suiteIds: [] }],
      operationIds: ["op-a"],
      endpointIds: ["endpoint-a"],
      testIds: ["test-a"], suiteIds: ["suite-a"],
    })).toThrow();
    expect(() => parseCoverageAnalysisOutput({
      backendId: "backend-a", summary: "Gap", facts: [], hypotheses: [],
      gaps: [{ gapId: "gap-a", priority: "high", rationale: "Misassociated",
        operationIds: ["op-b"], testIds: [], suiteIds: [] }],
      proposals: [], warnings: [],
    }, {
      backendId: "backend-a",
      gaps: [{ gapId: "gap-a", operationCitationId: "op-a", testIds: [], suiteIds: [] }],
      operationIds: ["op-a", "op-b"], endpointIds: ["endpoint-a", "endpoint-b"],
      testIds: [], suiteIds: [],
    })).toThrow();
  });
});
