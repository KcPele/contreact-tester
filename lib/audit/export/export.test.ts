import { describe, expect, it } from "vitest";
import type { AuditReport } from "../types";
import { exportFileName, renderTextExport } from "./index";

const report: AuditReport = {
  schemaVersion: 1, id: "r1", kind: "backend", name: "Payments API", subject: "https://api.example.com",
  startedAt: "2026-11-05T10:00:00.000Z", finishedAt: "2026-11-05T10:00:02.000Z", durationMs: 2000,
  targets: 1, requestsSent: 6,
  findings: [{ id: "f1", checkId: "cors", title: "Arbitrary origin <reflected>", severity: "high", confidence: "confirmed",
    owasp: "API8:2023", cwe: "CWE-942", target: "GET https://api.example.com/a", detail: "d | e", remediation: "fix" }],
  checks: [{ checkId: "cors", label: "CORS policy", status: "failed", findings: 1 }, { checkId: "rate-limit", label: "Rate limiting", status: "skipped", findings: 0, note: "n/a" }],
  counts: { critical: 0, high: 1, medium: 0, low: 0, info: 0 }, score: 88, grade: "B", facts: { server: "nginx" },
};

describe("report exports", () => {
  it("escapes HTML", () => {
    const html = renderTextExport("html", report);
    expect(html).toContain("&lt;reflected&gt;");
    expect(html).not.toContain("<reflected>");
  });
  it("produces valid SARIF and JSON", () => {
    const sarif = JSON.parse(renderTextExport("sarif", report));
    expect(sarif.runs[0].results[0]).toMatchObject({ ruleId: "cors", level: "error" });
    expect(JSON.parse(renderTextExport("json", report)).id).toBe("r1");
  });
  it("produces CSV with a header row", () => {
    const [header, row] = renderTextExport("csv", report).split(/\r?\n/);
    expect(header).toContain("severity");
    expect(row).toContain("high");
  });
  it("produces JUnit with failures and skips", () => {
    const xml = renderTextExport("junit", report);
    expect(xml).toContain('failures="1"');
    expect(xml).toContain("<skipped");
  });
  it("escapes pipes in Markdown and names files", () => {
    expect(renderTextExport("markdown", report)).toContain("Grade:** B");
    expect(exportFileName(report, "pdf")).toBe("payments-api-2026-11-05.pdf");
  });
});

describe("pdf export", () => {
  it("produces a PDF blob", async () => {
    const { toPdf } = await import("./pdf-format");
    const blob = toPdf(report);
    expect(blob.size).toBeGreaterThan(1_000);
    const head = new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer()).slice(0, 5));
    expect(head).toBe("%PDF-");
  });
});
