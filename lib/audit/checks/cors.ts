import { header, type BackendCheck, type CheckFinding } from "./context";

const PROBE_ORIGIN = "https://audit-probe.invalid";

export const corsCheck: BackendCheck = {
  id: "cors",
  label: "CORS policy",
  description: "Whether arbitrary or null origins are reflected, with or without credentials.",
  active: true,
  run: async ({ target, send }) => {
    const findings: CheckFinding[] = [];
    const preflight = await send({
      method: "OPTIONS",
      url: target.url,
      headers: {
        origin: PROBE_ORIGIN,
        "access-control-request-method": target.method,
        "access-control-request-headers": "authorization,content-type",
      },
    });
    const simple = target.method === "GET"
      ? await send({ method: "GET", url: target.url, headers: { ...target.headers, origin: PROBE_ORIGIN } })
      : preflight;

    for (const response of [preflight, simple]) {
      if (response.error) continue;
      const allowOrigin = header(response, "access-control-allow-origin");
      const credentials = header(response, "access-control-allow-credentials")?.toLowerCase() === "true";
      if (allowOrigin === PROBE_ORIGIN) {
        findings.push({
          title: credentials ? "Any origin can make credentialed requests" : "Arbitrary origin reflected",
          severity: credentials ? "high" : "medium",
          confidence: "confirmed",
          owasp: "API8:2023 Security Misconfiguration",
          cwe: "CWE-942",
          detail: `Access-Control-Allow-Origin echoed ${PROBE_ORIGIN}${credentials ? " with Allow-Credentials: true" : ""}.`,
          evidence: `access-control-allow-origin: ${allowOrigin}`,
          remediation: "Compare the Origin header against an explicit allowlist before echoing it.",
        });
        break;
      }
      if (allowOrigin === "*" && credentials) {
        findings.push({
          title: "Wildcard CORS with credentials",
          severity: "medium",
          confidence: "confirmed",
          owasp: "API8:2023 Security Misconfiguration",
          cwe: "CWE-942",
          detail: "Allow-Origin * together with Allow-Credentials true — the policy was never reviewed.",
          remediation: "Echo a specific allowed origin when credentials are needed.",
        });
        break;
      }
    }

    const nullProbe = await send({ method: "OPTIONS", url: target.url, headers: { origin: "null", "access-control-request-method": target.method } });
    if (!nullProbe.error && header(nullProbe, "access-control-allow-origin") === "null") {
      findings.push({
        title: "CORS trusts the null origin",
        severity: "medium",
        confidence: "confirmed",
        owasp: "API8:2023 Security Misconfiguration",
        cwe: "CWE-942",
        detail: "Sandboxed iframes and file:// pages send Origin: null and would be allowed.",
        remediation: "Never allowlist the literal origin `null`.",
      });
    }
    return findings;
  },
};
