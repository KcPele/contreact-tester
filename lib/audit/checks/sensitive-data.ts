import { truncate, type BackendCheck, type CheckFinding } from "./context";

export const SECRET_PATTERNS: Array<{ label: string; pattern: RegExp; severity: CheckFinding["severity"] }> = [
  { label: "Private key", pattern: /-----BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY-----/, severity: "critical" },
  { label: "AWS access key", pattern: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/, severity: "critical" },
  { label: "Stripe live secret key", pattern: /\bsk_live_[0-9a-zA-Z]{20,}\b/, severity: "critical" },
  { label: "GitHub token", pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/, severity: "critical" },
  { label: "Slack token", pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/, severity: "high" },
  { label: "Database connection string", pattern: /\b(postgres(ql)?|mysql|mongodb(\+srv)?):\/\/[^\s:"']+:[^\s@"']+@/i, severity: "critical" },
  { label: "Password hash", pattern: /\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/, severity: "high" },
];

const SENSITIVE_KEYS =
  /"(password|passwd|password_?hash|secret|client_?secret|api_?key|private_?key|ssn|card_?number|cvv|otp|mfa_?secret|refresh_?token)"\s*:\s*"[^"]{3,}"/i;

const JWT = /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/;

export const sensitiveDataCheck: BackendCheck = {
  id: "sensitive-data",
  label: "Sensitive data exposure",
  description: "Secrets, credentials, hashes and sensitive fields in response bodies.",
  active: false,
  run: ({ baseline }) => {
    const body = baseline.body;
    if (!body) return [];
    const findings: CheckFinding[] = [];
    for (const entry of SECRET_PATTERNS) {
      const match = body.match(entry.pattern);
      if (!match) continue;
      findings.push({
        title: `${entry.label} in response body`,
        severity: entry.severity,
        confidence: "likely",
        owasp: "API3:2023 Broken Object Property Level Authorization",
        cwe: "CWE-200",
        detail: `The body contains what looks like a ${entry.label.toLowerCase()}.`,
        evidence: `${match[0].slice(0, 8)}… (redacted)`,
        remediation: "Remove the value from the response and rotate it — assume it is compromised.",
      });
    }
    const key = body.match(SENSITIVE_KEYS);
    if (key) {
      findings.push({
        title: `Sensitive property "${key[1]}" returned`,
        severity: "high",
        confidence: "likely",
        owasp: "API3:2023 Broken Object Property Level Authorization",
        cwe: "CWE-213",
        detail: `A populated "${key[1]}" field is serialised to the client.`,
        evidence: truncate(`"${key[1]}": "…"`),
        remediation: "Serialise responses from an explicit allowlist of fields.",
      });
    }
    if (JWT.test(body) && !/token|access|refresh|login|auth/i.test(body.slice(0, 2_000))) {
      findings.push({
        title: "JWT embedded in a non-auth response",
        severity: "medium",
        confidence: "review",
        owasp: "API3:2023 Broken Object Property Level Authorization",
        cwe: "CWE-200",
        detail: "A bearer token appears in a body that does not look like an auth response.",
        remediation: "Return tokens only from authentication endpoints.",
      });
    }
    return findings;
  },
};
