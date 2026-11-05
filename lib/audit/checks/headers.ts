import { contentType, header, isHtml, type BackendCheck, type CheckFinding } from "./context";

/** Response headers every API should send, and why. */
export const securityHeadersCheck: BackendCheck = {
  id: "security-headers",
  label: "Security headers",
  description: "HSTS, nosniff, framing, referrer and caching policy on the response.",
  active: false,
  run: ({ target, baseline }) => {
    const findings: CheckFinding[] = [];
    const https = target.url.startsWith("https://");
    if (https && !header(baseline, "strict-transport-security")) {
      findings.push({
        title: "Missing Strict-Transport-Security",
        severity: "medium",
        confidence: "confirmed",
        owasp: "API8:2023 Security Misconfiguration",
        cwe: "CWE-319",
        detail: "HTTPS response without HSTS lets a network attacker downgrade the first request.",
        remediation: "Send `Strict-Transport-Security: max-age=31536000; includeSubDomains`.",
      });
    }
    if (header(baseline, "x-content-type-options")?.toLowerCase() !== "nosniff") {
      findings.push({
        title: "Missing X-Content-Type-Options: nosniff",
        severity: "low",
        confidence: "confirmed",
        owasp: "API8:2023 Security Misconfiguration",
        cwe: "CWE-693",
        detail: "Browsers may MIME-sniff the body and execute it as a different type.",
        remediation: "Send `X-Content-Type-Options: nosniff` on every response.",
      });
    }
    if (isHtml(baseline)) {
      const csp = header(baseline, "content-security-policy") ?? "";
      if (!header(baseline, "x-frame-options") && !/frame-ancestors/i.test(csp)) {
        findings.push({
          title: "HTML response can be framed",
          severity: "medium",
          confidence: "confirmed",
          owasp: "API8:2023 Security Misconfiguration",
          cwe: "CWE-1021",
          detail: "No X-Frame-Options or CSP frame-ancestors — clickjacking is possible.",
          remediation: "Send `Content-Security-Policy: frame-ancestors 'none'`.",
        });
      }
      if (!csp) {
        findings.push({
          title: "HTML response has no Content-Security-Policy",
          severity: "medium",
          confidence: "confirmed",
          owasp: "API8:2023 Security Misconfiguration",
          cwe: "CWE-693",
          detail: "Without a CSP any injected script runs with full page privileges.",
          remediation: "Define a CSP; start with `default-src 'self'` and tighten from reports.",
        });
      }
    }
    const authenticated = Object.keys(target.headers ?? {}).some((name) =>
      /^(authorization|cookie|x-api-key)$/i.test(name)
    );
    const cache = header(baseline, "cache-control") ?? "";
    if (authenticated && baseline.status < 300 && !/no-store|private/i.test(cache)) {
      findings.push({
        title: "Authenticated response is cacheable",
        severity: "low",
        confidence: "likely",
        owasp: "API8:2023 Security Misconfiguration",
        cwe: "CWE-524",
        detail: `Cache-Control is "${cache || "absent"}" on a response made with credentials.`,
        remediation: "Send `Cache-Control: no-store` on responses that contain user data.",
      });
    }
    return findings;
  },
};

const STACK_HEADERS = ["server", "x-powered-by", "x-aspnet-version", "x-aspnetmvc-version", "x-generator"];

export const infoDisclosureCheck: BackendCheck = {
  id: "info-disclosure",
  label: "Technology disclosure",
  description: "Headers that advertise server software and versions.",
  active: false,
  run: ({ baseline }) => {
    const findings: CheckFinding[] = [];
    for (const name of STACK_HEADERS) {
      const value = header(baseline, name);
      if (!value) continue;
      const versioned = /\d+(\.\d+)+/.test(value);
      findings.push({
        title: `Stack disclosed via ${name}`,
        severity: versioned ? "low" : "info",
        confidence: "confirmed",
        owasp: "API8:2023 Security Misconfiguration",
        cwe: "CWE-200",
        detail: `${name}: ${value}`,
        evidence: `${name}: ${value}`,
        remediation: `Remove or genericise the ${name} header.`,
      });
    }
    return findings;
  },
};

export const cookieFlagsCheck: BackendCheck = {
  id: "cookie-flags",
  label: "Cookie flags",
  description: "Secure, HttpOnly and SameSite on cookies the endpoint sets.",
  active: false,
  run: ({ target, baseline }) => {
    const raw = header(baseline, "set-cookie");
    if (!raw) return [];
    const findings: CheckFinding[] = [];
    for (const cookie of raw.split("\n")) {
      const name = cookie.split("=")[0]?.trim() ?? "cookie";
      const missing: string[] = [];
      if (target.url.startsWith("https://") && !/;\s*secure/i.test(cookie)) missing.push("Secure");
      if (!/;\s*httponly/i.test(cookie)) missing.push("HttpOnly");
      if (!/;\s*samesite=/i.test(cookie)) missing.push("SameSite");
      if (missing.length === 0) continue;
      const sessionLike = /sess|auth|token|sid|jwt/i.test(name);
      findings.push({
        title: `Cookie "${name}" missing ${missing.join(", ")}`,
        severity: sessionLike ? "medium" : "low",
        confidence: "confirmed",
        owasp: "API8:2023 Security Misconfiguration",
        cwe: "CWE-614",
        detail: `Set-Cookie for "${name}" lacks ${missing.join(", ")}.`,
        remediation: "Set cookies with `Secure; HttpOnly; SameSite=Lax` (or Strict).",
      });
    }
    return findings;
  },
};

export const transportCheck: BackendCheck = {
  id: "transport",
  label: "Transport security",
  description: "Plain-HTTP endpoints and missing HTTPS upgrades.",
  active: true,
  run: async ({ target, send }) => {
    if (!target.url.startsWith("http://")) return [];
    const host = new URL(target.url).hostname;
    if (host === "localhost" || host === "127.0.0.1") return [];
    const httpsUrl = target.url.replace(/^http:/, "https:");
    const upgraded = await send({ method: "HEAD", url: httpsUrl });
    return [
      {
        title: "Endpoint served over plain HTTP",
        severity: upgraded.error ? "high" : "medium",
        confidence: "confirmed",
        owasp: "API8:2023 Security Misconfiguration",
        cwe: "CWE-319",
        detail: upgraded.error
          ? "No HTTPS listener answered — credentials and data travel in clear text."
          : "HTTPS is available but this endpoint is configured over HTTP.",
        remediation: "Serve only over HTTPS and redirect HTTP with 308.",
      },
    ];
  },
};

export const contentTypeCheck: BackendCheck = {
  id: "content-type",
  label: "Content type",
  description: "JSON bodies labelled as HTML, or no content type at all.",
  active: false,
  run: ({ baseline }) => {
    const body = baseline.body.trim();
    if (!body) return [];
    const type = contentType(baseline);
    const looksJson = /^[[{]/.test(body);
    if (looksJson && type === "text/html") {
      return [
        {
          title: "JSON served as text/html",
          severity: "medium",
          confidence: "confirmed",
          owasp: "API8:2023 Security Misconfiguration",
          cwe: "CWE-79",
          detail: "A browser will render this body as HTML, turning reflected data into XSS.",
          remediation: "Return `Content-Type: application/json`.",
        },
      ];
    }
    if (!type) {
      return [
        {
          title: "Response has no Content-Type",
          severity: "low",
          confidence: "confirmed",
          owasp: "API8:2023 Security Misconfiguration",
          cwe: "CWE-16",
          detail: "Clients must guess the media type.",
          remediation: "Always send an explicit Content-Type.",
        },
      ];
    }
    return [];
  },
};
