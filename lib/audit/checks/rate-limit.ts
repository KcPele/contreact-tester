import { header, type BackendCheck } from "./context";

const BURST = 8;

export const rateLimitCheck: BackendCheck = {
  id: "rate-limit",
  label: "Rate limiting",
  description: `Sends a short burst of ${BURST} identical safe requests and looks for throttling.`,
  active: true,
  run: async ({ target, baseline, send, safeMethod }) => {
    if (!safeMethod) return [];
    const advertised = ["ratelimit-limit", "x-ratelimit-limit", "ratelimit-policy", "retry-after", "x-rate-limit-limit"]
      .some((name) => header(baseline, name));
    if (advertised) return [];
    const responses = await Promise.all(
      Array.from({ length: BURST }, () =>
        send({ method: target.method, url: target.url, headers: target.headers })
      )
    );
    const throttled = responses.some(
      (response) =>
        response.status === 429 ||
        ["ratelimit-limit", "x-ratelimit-limit", "retry-after"].some((name) => header(response, name))
    );
    if (throttled) return [];
    return [
      {
        title: "No rate limiting observed",
        severity: "low",
        confidence: "review",
        owasp: "API4:2023 Unrestricted Resource Consumption",
        cwe: "CWE-770",
        detail: `${BURST} rapid requests all succeeded with no 429 or RateLimit headers.`,
        remediation: "Throttle per client and advertise limits with RateLimit-* headers.",
      },
    ];
  },
};
