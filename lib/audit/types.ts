/**
 * Shared vocabulary for the audit engine: backend endpoint scans, frontend
 * site audits, automations and exported reports all speak these types.
 */

export const AUDIT_SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;
export type AuditSeverity = (typeof AUDIT_SEVERITIES)[number];

export const SEVERITY_WEIGHT: Record<AuditSeverity, number> = {
  critical: 25,
  high: 12,
  medium: 5,
  low: 2,
  info: 0,
};

export const AUDIT_KINDS = ["backend", "frontend", "spec", "dependencies"] as const;
export type AuditKind = (typeof AUDIT_KINDS)[number];

export type AuditConfidence = "confirmed" | "likely" | "review";

export type AuditFinding = {
  /** Stable across scans so findings can be diffed and triaged. */
  id: string;
  checkId: string;
  title: string;
  severity: AuditSeverity;
  confidence: AuditConfidence;
  /** OWASP API Top 10 (2023) or OWASP Top 10 (2021) category. */
  owasp?: string;
  cwe?: string;
  /** "GET https://api.example.com/users" or a page URL. */
  target: string;
  detail: string;
  evidence?: string;
  remediation: string;
};

export type ScanTarget = {
  /** Optional link back to a stored endpoint. */
  endpointId?: string;
  name?: string;
  method: string;
  url: string;
  headers?: Record<string, string>;
};

export type ProbeRequest = {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string;
  /** Follow redirects (default false so Location headers can be inspected). */
  followRedirects?: boolean;
};

export type ProbeResponse = {
  status: number;
  /** Lower-cased names. Multiple set-cookie values are joined by "\n". */
  headers: Record<string, string>;
  body: string;
  durationMs: number;
  /** Network failure, timeout or blocked target. Status is 0 when set. */
  error?: string;
};

export type Prober = (request: ProbeRequest) => Promise<ProbeResponse>;

export type CheckSummary = {
  checkId: string;
  label: string;
  status: "passed" | "failed" | "skipped" | "error";
  findings: number;
  note?: string;
};

export type AuditGrade = "A" | "B" | "C" | "D" | "F";

export type AuditReport = {
  schemaVersion: 1;
  id: string;
  kind: AuditKind;
  name: string;
  /** Base URL or site URL the audit was pointed at. */
  subject: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  targets: number;
  requestsSent: number;
  findings: AuditFinding[];
  checks: CheckSummary[];
  counts: Record<AuditSeverity, number>;
  score: number;
  grade: AuditGrade;
  /** Facts about the subject (framework, server, TLS, …). */
  facts: Record<string, string>;
};
