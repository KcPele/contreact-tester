import { describe, expect, it } from "vitest";
import { compareReports } from "./compare";
import type { AuditFinding, AuditReport } from "./types";

const finding = (id: string): AuditFinding => ({ id, checkId: "c", title: id, severity: "low", confidence: "confirmed", target: "t", detail: "", remediation: "" });
const report = (ids: string[], score: number): AuditReport => ({
  schemaVersion: 1, id: ids.join(), kind: "backend", name: "n", subject: "s", startedAt: "", finishedAt: "", durationMs: 0,
  targets: 1, requestsSent: 1, findings: ids.map(finding), checks: [], counts: { critical: 0, high: 0, medium: 0, low: ids.length, info: 0 }, score, grade: "A", facts: {},
});

describe("compareReports", () => {
  it("splits findings into introduced, resolved and persisting", () => {
    const result = compareReports(report(["a", "b"], 90), report(["b", "c"], 80));
    expect(result.introduced.map((entry) => entry.id)).toEqual(["a"]);
    expect(result.resolved.map((entry) => entry.id)).toEqual(["c"]);
    expect(result.persisting.map((entry) => entry.id)).toEqual(["b"]);
    expect(result.scoreDelta).toBe(10);
  });
});
