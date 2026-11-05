import { header, type BackendCheck } from "./context";

const RISKY = ["TRACE", "TRACK", "CONNECT"];

export const httpMethodsCheck: BackendCheck = {
  id: "http-methods",
  label: "HTTP methods",
  description: "Methods advertised by OPTIONS, and debug verbs that should be disabled.",
  active: true,
  run: async ({ target, send }) => {
    const response = await send({ method: "OPTIONS", url: target.url });
    if (response.error) return [];
    const allow = (header(response, "allow") ?? header(response, "access-control-allow-methods") ?? "")
      .toUpperCase()
      .split(/[\s,]+/)
      .filter(Boolean);
    const risky = allow.filter((method) => RISKY.includes(method));
    if (risky.length === 0) return [];
    return [
      {
        title: `Debug methods enabled: ${risky.join(", ")}`,
        severity: "low",
        confidence: "confirmed",
        owasp: "API8:2023 Security Misconfiguration",
        cwe: "CWE-16",
        detail: `OPTIONS advertises ${allow.join(", ")}.`,
        evidence: `allow: ${allow.join(", ")}`,
        remediation: "Disable TRACE/TRACK at the server or gateway.",
      },
    ];
  },
};
