import { stableId } from "../finding-id";
import { countBySeverity, gradeFor, scoreFindings, sortFindings } from "../scoring";
import type { AuditFinding, AuditReport, CheckSummary } from "../types";
import type { ParsedOperation, ParsedSpec } from "@/lib/swagger/types";
import { walkSchema, type SchemaIssue } from "./schema-walk";

type Finding = Omit<AuditFinding, "id" | "checkId" | "target">;
type SpecRule = { id: string; label: string; run: (operation: ParsedOperation, spec: ParsedSpec) => Finding[] };

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const PRIVATE_PATH = /\/(admin|internal|me|account|accounts|users?\/\{|orders?\/\{|billing|settings)/i;
/** Endpoints that must work without a session: sign-in, sign-up, recovery, token exchange, inbound webhooks. */
const PUBLIC_BY_DESIGN = /\/(auth|oauth|login|logout|signin|sign-in|signup|sign-up|register|token|refresh|password|forgot|reset|verify|verification|confirm|otp|magic-link|callback|webhooks?|security-questions)(\/|-|$)/i;
const SENSITIVE_QUERY = /^(token|access_?token|api_?key|apikey|password|passwd|secret|session|auth)$/i;
const API8 = "API8:2023 Security Misconfiguration";

const ruleAuth: SpecRule = {
  id: "spec-auth",
  label: "Authentication declared",
  run: (operation) => {
    if (operation.auth.length > 0) return [];
    if (PUBLIC_BY_DESIGN.test(operation.path)) {
      return MUTATING.has(operation.method)
        ? [{ title: "Public authentication endpoint", severity: "info", confidence: "review", owasp: "API2:2023 Broken Authentication", cwe: "CWE-307",
            detail: "Expected to be unauthenticated. Make sure it is rate limited and does not reveal whether an account exists.",
            remediation: "Rate limit per IP and per account, return identical responses for unknown users, and document 429." }]
        : [];
    }
    if (MUTATING.has(operation.method)) {
      return [{ title: "State-changing operation declares no security", severity: "high", confidence: "likely", owasp: "API2:2023 Broken Authentication", cwe: "CWE-306",
        detail: `${operation.method} has no security requirement, so the contract allows anonymous writes.`,
        remediation: "Add a security requirement (e.g. bearerAuth) to the operation or globally." }];
    }
    if (PRIVATE_PATH.test(operation.path)) {
      return [{ title: "Private-looking read declares no security", severity: "medium", confidence: "review", owasp: "API2:2023 Broken Authentication", cwe: "CWE-306",
        detail: "The path suggests user or admin data but no security requirement is declared.",
        remediation: "Declare the security requirement, or confirm the endpoint is intentionally public." }];
    }
    return [];
  },
};

const ruleCredentials: SpecRule = {
  id: "spec-credentials",
  label: "Credential transport",
  run: (operation) => {
    const findings: Finding[] = [];
    for (const hint of operation.auth) {
      if (hint.kind === "apiKey" && hint.location === "query") {
        findings.push({ title: `API key "${hint.parameterName ?? hint.name}" sent in the query string`, severity: "medium", confidence: "confirmed", owasp: API8, cwe: "CWE-598",
          detail: "Query strings end up in proxy logs, browser history and Referer headers.", remediation: "Accept the key in a header instead." });
      }
      if (hint.kind === "basic") {
        findings.push({ title: "HTTP Basic authentication", severity: "low", confidence: "confirmed", owasp: "API2:2023 Broken Authentication", cwe: "CWE-522",
          detail: "Basic auth sends a reusable password on every request.", remediation: "Prefer short-lived bearer tokens (OAuth2/OIDC)." });
      }
    }
    for (const parameter of operation.parameterDefinitions) {
      if (parameter.location === "query" && SENSITIVE_QUERY.test(parameter.name)) {
        findings.push({ title: `Sensitive value "${parameter.name}" in the query string`, severity: "high", confidence: "confirmed", owasp: API8, cwe: "CWE-598",
          detail: "Secrets in URLs leak through logs and Referer headers.", remediation: "Move it to a header or the request body." });
      }
    }
    return findings;
  },
};

const ISSUE_TEXT: Record<SchemaIssue["kind"], { title: string; owasp: string; cwe: string; fix: string }> = {
  "unbounded-string": { title: "Strings without maxLength", owasp: "API4:2023 Unrestricted Resource Consumption", cwe: "CWE-770", fix: "Add maxLength (or a format/pattern/enum) to every string." },
  "unbounded-number": { title: "Numbers without maximum", owasp: "API4:2023 Unrestricted Resource Consumption", cwe: "CWE-1284", fix: "Add minimum/maximum to numeric inputs." },
  "unbounded-array": { title: "Arrays without maxItems", owasp: "API4:2023 Unrestricted Resource Consumption", cwe: "CWE-770", fix: "Add maxItems to array inputs." },
  "open-object": { title: "Request objects accept unknown properties", owasp: "API3:2023 Broken Object Property Level Authorization", cwe: "CWE-915", fix: "Set additionalProperties: false to block mass assignment." },
};

const ruleInputBounds: SpecRule = {
  id: "spec-input-bounds",
  label: "Input constraints",
  run: (operation) => {
    const issues = walkSchema(operation.requestBodyDefinition?.schema);
    for (const parameter of operation.parameterDefinitions) {
      if (parameter.location === "header") continue;
      walkSchema(parameter.schema, `${parameter.location}.${parameter.name}`, 0, issues);
    }
    const byKind = new Map<SchemaIssue["kind"], string[]>();
    for (const issue of issues) byKind.set(issue.kind, [...(byKind.get(issue.kind) ?? []), issue.path]);
    return [...byKind.entries()].map(([kind, paths]) => ({
      title: ISSUE_TEXT[kind].title,
      severity: kind === "open-object" && MUTATING.has(operation.method) ? "medium" : "low",
      confidence: "confirmed",
      owasp: ISSUE_TEXT[kind].owasp,
      cwe: ISSUE_TEXT[kind].cwe,
      detail: `${paths.length} field(s): ${paths.slice(0, 5).join(", ")}${paths.length > 5 ? "…" : ""}`,
      remediation: ISSUE_TEXT[kind].fix,
    }));
  },
};

const ruleResponses: SpecRule = {
  id: "spec-responses",
  label: "Documented responses",
  run: (operation) => {
    const statuses = operation.responses.map((response) => response.status);
    const findings: Finding[] = [];
    if (operation.auth.length > 0 && !statuses.some((status) => status === "401" || status === "403" || status === "4XX" || status === "default")) {
      findings.push({ title: "No 401/403 response documented", severity: "low", confidence: "confirmed", owasp: "API9:2023 Improper Inventory Management", cwe: "CWE-1059",
        detail: "Clients and tests cannot rely on a defined failure for bad credentials.", remediation: "Document 401 and 403 responses." });
    }
    const success = operation.responses.filter((response) => response.status.startsWith("2"));
    if (success.length > 0 && success.every((response) => response.schema === undefined) && operation.method !== "DELETE") {
      findings.push({ title: "Success response has no schema", severity: "low", confidence: "confirmed", owasp: "API3:2023 Broken Object Property Level Authorization", cwe: "CWE-213",
        detail: "Without a response schema nobody can review which properties are exposed.", remediation: "Define a response schema listing exactly the returned fields." });
    }
    if (!statuses.includes("429")) {
      findings.push({ title: "No 429 response documented", severity: "info", confidence: "confirmed", owasp: "API4:2023 Unrestricted Resource Consumption", cwe: "CWE-770",
        detail: "Rate limiting is not part of the contract.", remediation: "Document 429 with Retry-After and enforce it." });
    }
    return findings;
  },
};

const ruleIdentifiers: SpecRule = {
  id: "spec-identifiers",
  label: "Object identifiers",
  run: (operation) =>
    operation.parameterDefinitions
      .filter((parameter) => parameter.location === "path" && /id$/i.test(parameter.name))
      .filter((parameter) => ["integer", "number"].includes(String((parameter.schema as { type?: unknown } | undefined)?.type)))
      .map((parameter) => ({
        title: `Sequential identifier "${parameter.name}"`, severity: "info" as const, confidence: "review" as const,
        owasp: "API1:2023 Broken Object Level Authorization", cwe: "CWE-639",
        detail: "Guessable integer ids make object-level authorization bugs easy to exploit.",
        remediation: "Check ownership on every lookup; consider UUIDs for public identifiers.",
      })),
};

export const SPEC_RULES: readonly SpecRule[] = [ruleAuth, ruleCredentials, ruleInputBounds, ruleResponses, ruleIdentifiers];
export const SPEC_RULE_CATALOGUE = [...SPEC_RULES.map(({ id, label }) => ({ id, label })), { id: "spec-transport", label: "Server transport" }];

function serverFindings(spec: ParsedSpec): Finding[] {
  const findings: Finding[] = [];
  for (const url of spec.baseUrls) {
    if (url.startsWith("http://") && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(url)) {
      findings.push({ title: `Server declared over plain HTTP: ${url}`, severity: "medium", confidence: "confirmed", owasp: API8, cwe: "CWE-319",
        detail: "Clients generated from this spec will send credentials unencrypted.", remediation: "Declare https:// servers only." });
    }
  }
  if (spec.operations.every((operation) => operation.auth.length === 0)) {
    findings.push({ title: "No security schemes used anywhere", severity: "medium", confidence: "confirmed", owasp: "API2:2023 Broken Authentication", cwe: "CWE-306",
      detail: "Not a single operation declares authentication.", remediation: "Define components.securitySchemes and apply them." });
  }
  return findings;
}

/** Static, traffic-free review of an OpenAPI/Swagger contract. */
export function runSpecAudit(spec: ParsedSpec, options: { subject?: string; now?: () => Date } = {}): AuditReport {
  const now = options.now ?? (() => new Date());
  const started = now();
  const findings = new Map<string, AuditFinding>();
  const tallies = new Map<string, number>();
  const add = (checkId: string, target: string, finding: Finding) => {
    const id = stableId(checkId, target, finding.title);
    if (findings.has(id)) return;
    findings.set(id, { ...finding, id, checkId, target });
    tallies.set(checkId, (tallies.get(checkId) ?? 0) + 1);
  };
  for (const operation of spec.operations) {
    for (const rule of SPEC_RULES) {
      for (const finding of rule.run(operation, spec)) add(rule.id, `${operation.method} ${operation.path}`, finding);
    }
  }
  for (const finding of serverFindings(spec)) add("spec-transport", spec.title, finding);

  const checks: CheckSummary[] = SPEC_RULE_CATALOGUE.map(({ id, label }) => ({
    checkId: id, label, status: tallies.get(id) ? "failed" : "passed", findings: tallies.get(id) ?? 0,
  }));
  const list = sortFindings([...findings.values()]);
  const counts = countBySeverity(list);
  const score = scoreFindings(list);
  const finished = now();
  return {
    schemaVersion: 1,
    id: `spec-${started.getTime().toString(36)}-${stableId(spec.sourceId)}`,
    kind: "spec",
    name: spec.title,
    subject: options.subject ?? spec.baseUrls[0] ?? spec.title,
    startedAt: started.toISOString(),
    finishedAt: finished.toISOString(),
    durationMs: finished.getTime() - started.getTime(),
    targets: spec.operations.length,
    requestsSent: 0,
    findings: list,
    checks,
    counts,
    score,
    grade: gradeFor(score, counts),
    facts: { specVersion: spec.version, operations: String(spec.operations.length), servers: spec.baseUrls.join(", ") || "none" },
  };
}
