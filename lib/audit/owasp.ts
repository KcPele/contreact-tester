import type { AuditReport } from "./types";

export type OwaspCategory = { code: string; name: string };

export const OWASP_API_2023: readonly OwaspCategory[] = [
  { code: "API1:2023", name: "Broken Object Level Authorization" },
  { code: "API2:2023", name: "Broken Authentication" },
  { code: "API3:2023", name: "Broken Object Property Level Authorization" },
  { code: "API4:2023", name: "Unrestricted Resource Consumption" },
  { code: "API5:2023", name: "Broken Function Level Authorization" },
  { code: "API6:2023", name: "Unrestricted Access to Sensitive Business Flows" },
  { code: "API7:2023", name: "Server Side Request Forgery" },
  { code: "API8:2023", name: "Security Misconfiguration" },
  { code: "API9:2023", name: "Improper Inventory Management" },
  { code: "API10:2023", name: "Unsafe Consumption of APIs" },
];

export const OWASP_WEB_2021: readonly OwaspCategory[] = [
  { code: "A01:2021", name: "Broken Access Control" },
  { code: "A02:2021", name: "Cryptographic Failures" },
  { code: "A03:2021", name: "Injection" },
  { code: "A04:2021", name: "Insecure Design" },
  { code: "A05:2021", name: "Security Misconfiguration" },
  { code: "A06:2021", name: "Vulnerable and Outdated Components" },
  { code: "A07:2021", name: "Identification and Authentication Failures" },
  { code: "A08:2021", name: "Software and Data Integrity Failures" },
  { code: "A09:2021", name: "Security Logging and Monitoring Failures" },
  { code: "A10:2021", name: "Server-Side Request Forgery" },
];

/** Which categories each check exercises — "tested" even when it finds nothing. */
const CHECK_CATEGORIES: Record<string, string[]> = {
  "auth-bypass": ["API2:2023", "A07:2021"],
  "sensitive-data": ["API3:2023", "A02:2021"],
  injection: ["API8:2023", "A03:2021"],
  cors: ["API8:2023", "A05:2021"],
  "security-headers": ["API8:2023", "A05:2021"],
  "cookie-flags": ["API8:2023", "A05:2021"],
  transport: ["API8:2023", "A02:2021"],
  "open-redirect": ["A01:2021"],
  "rate-limit": ["API4:2023"],
  "http-methods": ["API8:2023", "A05:2021"],
  "info-disclosure": ["API8:2023", "A05:2021"],
  "content-type": ["API8:2023", "A05:2021"],
  csp: ["A05:2021", "A03:2021"],
  "page-headers": ["A05:2021"],
  "source-maps": ["A05:2021"],
  "client-secrets": ["A02:2021"],
  "exposed-files": ["A05:2021"],
  markup: ["A08:2021"],
  "known-vulnerabilities": ["A06:2021"],
  "spec-auth": ["API2:2023"],
  "spec-credentials": ["API8:2023", "API2:2023"],
  "spec-input-bounds": ["API4:2023", "API3:2023"],
  "spec-responses": ["API9:2023", "API3:2023", "API4:2023"],
  "spec-identifiers": ["API1:2023"],
  "spec-transport": ["API8:2023"],
};

export type CoverageStatus = "failed" | "passed" | "not-tested";
export type CoverageRow = OwaspCategory & { status: CoverageStatus; findings: number };

/** OWASP coverage for one report: failed, tested-and-clean, or not tested. */
export function owaspCoverage(report: AuditReport): { standard: string; rows: CoverageRow[] } {
  const api = report.kind === "backend" || report.kind === "spec";
  const categories = api ? OWASP_API_2023 : OWASP_WEB_2021;
  const tested = new Set(
    report.checks.filter((check) => check.status === "passed" || check.status === "failed").flatMap((check) => CHECK_CATEGORIES[check.checkId] ?? [])
  );
  const rows = categories.map((category) => {
    const prefix = category.code.split(":")[0]!;
    const findings = report.findings.filter((finding) => {
      const owasp = finding.owasp ?? "";
      return owasp.startsWith(`${prefix}:`) || owasp.includes(` ${prefix}:`) || owasp.includes(`/ ${prefix}:`);
    }).length;
    const status: CoverageStatus = findings > 0 ? "failed" : tested.has(category.code) ? "passed" : "not-tested";
    return { ...category, status, findings };
  });
  return { standard: api ? "OWASP API Security Top 10 (2023)" : "OWASP Top 10 (2021)", rows };
}
