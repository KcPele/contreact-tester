import Papa from "papaparse";
import { owaspCoverage } from "../owasp";
import { AUDIT_SEVERITIES, type AuditReport } from "../types";

export function toJson(report: AuditReport): string {
  return JSON.stringify(report, null, 2);
}

export function toCsv(report: AuditReport): string {
  return Papa.unparse(
    report.findings.map((finding) => ({
      id: finding.id,
      severity: finding.severity,
      confidence: finding.confidence,
      check: finding.checkId,
      title: finding.title,
      target: finding.target,
      owasp: finding.owasp ?? "",
      cwe: finding.cwe ?? "",
      detail: finding.detail,
      evidence: finding.evidence ?? "",
      remediation: finding.remediation,
    }))
  );
}

const escapeCell = (value: string) => value.replace(/\|/g, "\\|").replace(/\n/g, " ");

export function toMarkdown(report: AuditReport): string {
  const lines = [
    `# Security audit — ${report.name}`,
    "",
    `**Subject:** ${report.subject}  `,
    `**Grade:** ${report.grade} (${report.score}/100)  `,
    `**Scanned:** ${report.startedAt} · ${report.targets} target(s) · ${report.requestsSent} request(s)`,
    "",
    "| Severity | Count |",
    "| --- | --- |",
    ...AUDIT_SEVERITIES.map((level) => `| ${level} | ${report.counts[level]} |`),
    "",
  ];
  if (Object.keys(report.facts).length) {
    lines.push("## Facts", "", ...Object.entries(report.facts).map(([key, value]) => `- **${key}:** ${value}`), "");
  }
  lines.push("## Checks", "", "| Check | Status | Findings |", "| --- | --- | --- |");
  lines.push(...report.checks.map((check) => `| ${escapeCell(check.label)} | ${check.status} | ${check.findings} |`), "");
  const coverage = owaspCoverage(report);
  lines.push(`## OWASP coverage — ${coverage.standard}`, "", "| Category | Status |", "| --- | --- |");
  lines.push(...coverage.rows.map((row) => `| ${row.code} ${row.name} | ${row.status === "failed" ? `${row.findings} finding(s)` : row.status} |`), "");
  lines.push("## Findings", "");
  if (report.findings.length === 0) lines.push("_No findings._");
  for (const finding of report.findings) {
    lines.push(
      `### [${finding.severity.toUpperCase()}] ${finding.title}`,
      "",
      `- **Target:** \`${finding.target}\``,
      ...(finding.owasp ? [`- **OWASP:** ${finding.owasp}`] : []),
      ...(finding.cwe ? [`- **CWE:** ${finding.cwe}`] : []),
      `- **Confidence:** ${finding.confidence}`,
      "",
      finding.detail,
      "",
      ...(finding.evidence ? ["```", finding.evidence, "```", ""] : []),
      `**Fix:** ${finding.remediation}`,
      ""
    );
  }
  return lines.join("\n");
}

const SARIF_LEVEL = { critical: "error", high: "error", medium: "warning", low: "note", info: "note" } as const;

export function toSarif(report: AuditReport): string {
  const rules = [...new Map(report.findings.map((finding) => [finding.checkId, finding])).values()];
  return JSON.stringify(
    {
      $schema: "https://json.schemastore.org/sarif-2.1.0.json",
      version: "2.1.0",
      runs: [
        {
          tool: {
            driver: {
              name: "contract-tester-audit",
              informationUri: "https://github.com/",
              rules: rules.map((finding) => ({
                id: finding.checkId,
                name: finding.checkId,
                shortDescription: { text: finding.title },
                properties: { tags: [finding.owasp, finding.cwe].filter(Boolean) },
              })),
            },
          },
          results: report.findings.map((finding) => ({
            ruleId: finding.checkId,
            level: SARIF_LEVEL[finding.severity],
            message: { text: `${finding.title}: ${finding.detail} Fix: ${finding.remediation}` },
            partialFingerprints: { auditFindingId: finding.id },
            locations: [{ physicalLocation: { artifactLocation: { uri: finding.target.replace(/^[A-Z]+ /, "") } } }],
            properties: { severity: finding.severity, confidence: finding.confidence },
          })),
        },
      ],
    },
    null,
    2
  );
}

const xml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** JUnit XML so CI systems render each check as a test case. */
export function toJunit(report: AuditReport): string {
  const cases = report.checks.map((check) => {
    const failures = report.findings.filter((finding) => finding.checkId === check.checkId && finding.severity !== "info");
    const body = check.status === "skipped"
      ? `<skipped message="${xml(check.note ?? "skipped")}"/>`
      : failures.map((finding) => `<failure type="${finding.severity}" message="${xml(finding.title)}">${xml(`${finding.target}\n${finding.detail}\nFix: ${finding.remediation}`)}</failure>`).join("");
    return `    <testcase classname="audit.${xml(report.kind)}" name="${xml(check.label)}">${body}</testcase>`;
  });
  const failures = report.checks.filter((check) => report.findings.some((finding) => finding.checkId === check.checkId && finding.severity !== "info")).length;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites name="${xml(report.name)}" tests="${report.checks.length}" failures="${failures}">`,
    `  <testsuite name="${xml(report.subject)}" tests="${report.checks.length}" failures="${failures}" timestamp="${report.startedAt}">`,
    ...cases,
    "  </testsuite>",
    "</testsuites>",
  ].join("\n");
}
