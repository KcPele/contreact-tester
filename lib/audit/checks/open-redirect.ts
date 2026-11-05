import { header, withQuery, type BackendCheck } from "./context";

const REDIRECT_PARAMS = /^(redirect|redirect_?uri|redirect_?url|return|return_?to|returnurl|next|url|continue|dest|destination|goto|callback)$/i;
const PROBE = "https://audit-probe.invalid/landing";

export const openRedirectCheck: BackendCheck = {
  id: "open-redirect",
  label: "Open redirect",
  description: "Redirect-style query parameters that send users to any host.",
  active: true,
  run: async ({ target, send, safeMethod }) => {
    if (!safeMethod) return [];
    const url = new URL(target.url);
    const candidates = [...url.searchParams.keys()].filter((name) => REDIRECT_PARAMS.test(name));
    if (candidates.length === 0) return [];
    const findings = [];
    for (const name of candidates.slice(0, 3)) {
      const response = await send({ method: "GET", url: withQuery(target.url, name, PROBE), headers: target.headers });
      const location = header(response, "location") ?? "";
      if (response.status >= 300 && response.status < 400 && location.startsWith("https://audit-probe.invalid")) {
        findings.push({
          title: `Open redirect via "${name}"`,
          severity: "medium" as const,
          confidence: "confirmed" as const,
          owasp: "A01:2021 Broken Access Control",
          cwe: "CWE-601",
          detail: `Setting "${name}" to an external URL produced a ${response.status} to it.`,
          evidence: `location: ${location}`,
          remediation: "Only redirect to relative paths or an allowlist of hosts.",
        });
      }
    }
    return findings;
  },
};
