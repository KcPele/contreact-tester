import { describe, expect, it } from "vitest";
import { owaspCoverage } from "./owasp";
import type { AuditReport } from "./types";

const base: AuditReport = {
  schemaVersion: 1, id: "r", kind: "backend", name: "n", subject: "s", startedAt: "", finishedAt: "", durationMs: 0, targets: 1, requestsSent: 1,
  findings: [{ id: "1", checkId: "auth-bypass", title: "t", severity: "high", confidence: "confirmed", owasp: "API2:2023 Broken Authentication", target: "x", detail: "", remediation: "" }],
  checks: [
    { checkId: "auth-bypass", label: "a", status: "failed", findings: 1 },
    { checkId: "rate-limit", label: "r", status: "passed", findings: 0 },
    { checkId: "open-redirect", label: "o", status: "skipped", findings: 0 },
  ],
  counts: { critical: 0, high: 1, medium: 0, low: 0, info: 0 }, score: 88, grade: "B", facts: {},
};

describe("owaspCoverage", () => {
  it("marks failed, tested-clean and untested API categories", () => {
    const { standard, rows } = owaspCoverage(base);
    expect(standard).toContain("API Security");
    const byCode = Object.fromEntries(rows.map((row) => [row.code, row.status]));
    expect(byCode["API2:2023"]).toBe("failed");
    expect(byCode["API4:2023"]).toBe("passed");
    expect(byCode["API1:2023"]).toBe("not-tested");
  });

  it("uses the web Top 10 for dependency reports and matches composite labels", () => {
    const { rows } = owaspCoverage({
      ...base,
      kind: "dependencies",
      checks: [{ checkId: "known-vulnerabilities", label: "k", status: "passed", findings: 0 }],
      findings: [{ ...base.findings[0]!, owasp: "API8:2023 / A03:2021 Injection" }],
    });
    expect(rows.find((row) => row.code === "A06:2021")?.status).toBe("passed");
    expect(rows.find((row) => row.code === "A03:2021")?.status).toBe("failed");
  });
});
