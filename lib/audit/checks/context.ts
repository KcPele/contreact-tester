import type {
  AuditConfidence,
  AuditSeverity,
  ProbeResponse,
  Prober,
  ScanTarget,
} from "../types";

export type CheckFinding = {
  title: string;
  severity: AuditSeverity;
  confidence: AuditConfidence;
  owasp?: string;
  cwe?: string;
  detail: string;
  evidence?: string;
  remediation: string;
};

export type CheckContext = {
  target: ScanTarget;
  /** The request exactly as configured, including credentials. */
  baseline: ProbeResponse;
  send: Prober;
  /** Headers that carry credentials for this target, if any. */
  authHeaders: Record<string, string>;
  /** False for POST/PUT/PATCH/DELETE: only non-mutating probes run there. */
  safeMethod: boolean;
};

export type BackendCheck = {
  id: string;
  label: string;
  description: string;
  /** Sends additional requests beyond the baseline. */
  active: boolean;
  run: (context: CheckContext) => Promise<CheckFinding[]> | CheckFinding[];
};

export const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const AUTH_HEADER = /^(authorization|x-api-key|api-key|x-auth-token|cookie)$/i;

export function header(response: ProbeResponse, name: string): string | undefined {
  return response.headers[name.toLowerCase()];
}

export function contentType(response: ProbeResponse): string {
  return (header(response, "content-type") ?? "").split(";")[0]!.trim().toLowerCase();
}

export function isHtml(response: ProbeResponse): boolean {
  return contentType(response) === "text/html";
}

export function truncate(text: string, max = 240): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Same URL with one query parameter set. */
export function withQuery(url: string, name: string, value: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set(name, value);
  return parsed.toString();
}

export function headersWithout(
  headers: Record<string, string> | undefined,
  pattern: RegExp
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers ?? {}).filter(([name]) => !pattern.test(name))
  );
}
