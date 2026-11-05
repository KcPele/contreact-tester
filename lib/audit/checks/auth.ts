import { AUTH_HEADER, headersWithout, type BackendCheck } from "./context";

function similar(left: string, right: string): boolean {
  if (!left || !right) return false;
  if (left === right) return true;
  const shorter = Math.min(left.length, right.length);
  const longer = Math.max(left.length, right.length);
  return shorter / longer > 0.9 && left.slice(0, 200) === right.slice(0, 200);
}

export const authBypassCheck: BackendCheck = {
  id: "auth-bypass",
  label: "Authentication enforcement",
  description: "Replays the request without credentials (and with a forged token).",
  active: true,
  run: async ({ target, baseline, send, authHeaders, safeMethod }) => {
    if (!safeMethod) return [];
    if (Object.keys(authHeaders).length === 0) {
      // Nothing to strip. An unauthenticated 2xx is only interesting if the
      // endpoint looks like it should be private.
      if (baseline.status < 300 && /\/(admin|internal|private|me|account|users?\/\d+)/i.test(target.url)) {
        return [
          {
            title: "Sensitive-looking endpoint answers without credentials",
            severity: "medium",
            confidence: "review",
            owasp: "API2:2023 Broken Authentication",
            cwe: "CWE-306",
            detail: `${target.method} returned ${baseline.status} with no credentials supplied.`,
            remediation: "Confirm this endpoint is meant to be public; otherwise require authentication.",
          },
        ];
      }
      return [];
    }
    if (baseline.status >= 400) return [];

    const stripped = headersWithout(target.headers, AUTH_HEADER);
    const anonymous = await send({ method: target.method, url: target.url, headers: stripped });
    if (!anonymous.error && anonymous.status < 300) {
      const same = similar(anonymous.body, baseline.body);
      return [
        {
          title: same ? "Endpoint ignores missing credentials" : "Endpoint answers anonymously",
          severity: same ? "critical" : "high",
          confidence: same ? "confirmed" : "likely",
          owasp: "API2:2023 Broken Authentication",
          cwe: "CWE-287",
          detail: `Without credentials the endpoint returned ${anonymous.status}${same ? " and the same body" : ""}.`,
          evidence: `authenticated ${baseline.status} vs anonymous ${anonymous.status}`,
          remediation: "Reject requests without valid credentials with 401 before any work is done.",
        },
      ];
    }

    const forged = await send({
      method: target.method,
      url: target.url,
      headers: {
        ...stripped,
        authorization:
          "Bearer eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJhdWRpdCIsInJvbGUiOiJhZG1pbiJ9.",
      },
    });
    if (!forged.error && forged.status < 300) {
      return [
        {
          title: "Unsigned (alg=none) JWT accepted",
          severity: "critical",
          confidence: "likely",
          owasp: "API2:2023 Broken Authentication",
          cwe: "CWE-347",
          detail: `A token with alg "none" and no signature returned ${forged.status}.`,
          remediation: "Pin the expected algorithm when verifying JWTs and reject `none`.",
        },
      ];
    }
    return [];
  },
};
