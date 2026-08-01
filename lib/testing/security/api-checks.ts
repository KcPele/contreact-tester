import type { EndpointConfig } from "@/lib/endpoints/types";
import { compareCodeUnits } from "../deterministic-order";
import type { ApiTestRun, TestCaseRunResult } from "../types";

/**
 * OWASP API Top 10 checks over evidence you already have.
 *
 * Every check here is **passive**: it reads endpoint documentation and the
 * responses a run already produced, and sends nothing. That is a deliberate
 * limit rather than a shortcut — an active scanner pointed at an API by someone
 * who has not thought about it is how a testing tool causes an incident, and
 * the categories that genuinely need probing (BOLA, BFLA) are covered by the
 * persona matrix, where the operator has to state the expected boundary first.
 *
 * A category with nothing to read is reported as **not assessed**. An empty
 * findings list from an API nobody exercised is not a clean bill of health.
 */

export const API_SECURITY_CATEGORIES = [
  "API2:authentication",
  "API3:property-exposure",
  "API4:resource-consumption",
  "API7:ssrf",
  "API8:misconfiguration",
  "API9:inventory",
] as const;

export type ApiSecurityCategory = (typeof API_SECURITY_CATEGORIES)[number];

export type ApiSecuritySeverity = "high" | "medium" | "low";

export type ApiSecurityFinding = {
  category: ApiSecurityCategory;
  severity: ApiSecuritySeverity;
  endpointId?: string;
  operation?: string;
  detail: string;
  /** What to change, phrased as an action. */
  remediation: string;
};

export type ApiSecurityReport = {
  schemaVersion: 1;
  findings: ApiSecurityFinding[];
  /** Categories that had evidence to read. */
  assessed: ApiSecurityCategory[];
  /** Categories with nothing to read, and why. */
  notAssessed: Array<{ category: ApiSecurityCategory; reason: string }>;
  counts: Record<ApiSecuritySeverity, number>;
};

export const CATEGORY_LABELS: Record<ApiSecurityCategory, string> = {
  "API2:authentication": "Broken authentication",
  "API3:property-exposure": "Excessive data exposure",
  "API4:resource-consumption": "Unrestricted resource consumption",
  "API7:ssrf": "Server-side request forgery",
  "API8:misconfiguration": "Security misconfiguration",
  "API9:inventory": "Improper inventory management",
};

/** Headers a browser-facing API is expected to set. */
const EXPECTED_HEADERS: Array<{ name: string; remediation: string }> = [
  {
    name: "x-content-type-options",
    remediation: "Send `x-content-type-options: nosniff` so a browser cannot re-interpret the body.",
  },
  {
    name: "strict-transport-security",
    remediation: "Send HSTS so a downgraded request is never made in the first place.",
  },
];

/** Header values that describe the stack rather than the response. */
const DISCLOSING_HEADERS = ["server", "x-powered-by", "x-aspnet-version"];

const SENSITIVE_PROPERTY =
  /^(password|passwd|password_hash|hash|salt|token|secret|api_?key|private_?key|ssn|social_?security|card_?number|cvv|pin)$/i;

/**
 * Any name that ends in url/uri/endpoint, plus the well-known bare ones.
 * `callback_url` and `return_url` are among the commonest SSRF parameters, so
 * an exact-match list is the wrong shape for this check.
 */
const URL_LIKE_PARAMETER =
  /(^|_)(url|uri|endpoint|href)$|^(link|callback|redirect|webhook|target|dest|destination|next|fetch|proxy)$/i;

const PAGINATION_PARAMETER = /^(limit|per_?page|page_?size|size|count|top)$/i;

function operationOf(endpoint: EndpointConfig): string {
  const path = endpoint.url.replace(/^[a-z][a-z\d+.-]*:\/\/[^/]+/i, "").split("?")[0];
  return `${endpoint.method} ${path || endpoint.url}`;
}

function headerValue(
  headers: Record<string, string> | undefined,
  name: string
): string | undefined {
  if (!headers) return undefined;
  const key = Object.keys(headers).find((entry) => entry.toLowerCase() === name);
  return key === undefined ? undefined : headers[key];
}

/** Property paths in a body, bounded so one huge response cannot dominate. */
function propertyNames(value: unknown, depth = 0, found: string[] = []): string[] {
  if (depth > 5 || found.length >= 200) return found;
  if (Array.isArray(value)) {
    if (value.length > 0) propertyNames(value[0], depth + 1, found);
    return found;
  }
  if (value === null || typeof value !== "object") return found;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    found.push(key);
    propertyNames(child, depth + 1, found);
    if (found.length >= 200) break;
  }
  return found;
}

function checkAuthentication(
  endpoints: readonly EndpointConfig[],
  results: readonly TestCaseRunResult[],
  findings: ApiSecurityFinding[]
): void {
  const byId = new Map(endpoints.map((entry) => [entry.id, entry]));
  for (const result of results) {
    const endpoint = byId.get(result.endpointId);
    if (!endpoint || !result.request || !result.response) continue;
    const authenticated = Object.keys(result.request.headers).some((name) =>
      /^(authorization|x-api-key|api-key|cookie)$/i.test(name)
    );
    if (authenticated) continue;
    // A successful unauthenticated call to an endpoint the spec says needs
    // credentials is the clearest possible signal, and needs no probe.
    const requiresAuth = (endpoint.parameterDefinitions ?? []).some(
      (parameter) =>
        parameter.location === "header" &&
        /^(authorization|x-api-key|api-key)$/i.test(parameter.name) &&
        parameter.required
    );
    if (requiresAuth && result.response.status < 400) {
      findings.push({
        category: "API2:authentication",
        severity: "high",
        endpointId: endpoint.id,
        operation: operationOf(endpoint),
        detail: `Returned ${result.response.status} without credentials, though the spec marks authentication required.`,
        remediation: "Reject unauthenticated requests with 401 before any work is done.",
      });
    }
  }
}

function checkPropertyExposure(
  endpoints: readonly EndpointConfig[],
  results: readonly TestCaseRunResult[],
  findings: ApiSecurityFinding[]
): void {
  const byId = new Map(endpoints.map((entry) => [entry.id, entry]));
  const seen = new Set<string>();
  for (const result of results) {
    if (!result.response?.body) continue;
    const endpoint = byId.get(result.endpointId);
    for (const name of new Set(propertyNames(result.response.body))) {
      if (!SENSITIVE_PROPERTY.test(name)) continue;
      const key = `${result.endpointId}:${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push({
        category: "API3:property-exposure",
        severity: "high",
        ...(endpoint ? { endpointId: endpoint.id, operation: operationOf(endpoint) } : {}),
        detail: `The response body contains a property named "${name}".`,
        remediation:
          "Serialise responses from an explicit allowlist of fields rather than returning the stored record.",
      });
    }
  }
}

function checkResourceConsumption(
  endpoints: readonly EndpointConfig[],
  findings: ApiSecurityFinding[]
): void {
  for (const endpoint of endpoints) {
    if (endpoint.method !== "GET") continue;
    const parameters = endpoint.parameterDefinitions ?? [];
    const pagination = parameters.find((parameter) => PAGINATION_PARAMETER.test(parameter.name));
    if (!pagination) continue;
    const schema = pagination.schema;
    const maximum =
      schema !== null && typeof schema === "object" && !Array.isArray(schema)
        ? (schema as Record<string, unknown>).maximum
        : undefined;
    if (typeof maximum === "number") continue;
    findings.push({
      category: "API4:resource-consumption",
      severity: "medium",
      endpointId: endpoint.id,
      operation: operationOf(endpoint),
      detail: `"${pagination.name}" has no documented maximum, so a caller may request an unbounded page.`,
      remediation: `Document and enforce a maximum on "${pagination.name}".`,
    });
  }
}

function checkSsrf(
  endpoints: readonly EndpointConfig[],
  findings: ApiSecurityFinding[]
): void {
  for (const endpoint of endpoints) {
    for (const parameter of endpoint.parameterDefinitions ?? []) {
      if (!URL_LIKE_PARAMETER.test(parameter.name)) continue;
      findings.push({
        category: "API7:ssrf",
        severity: "medium",
        endpointId: endpoint.id,
        operation: operationOf(endpoint),
        detail: `"${parameter.name}" accepts a URL the server may fetch.`,
        remediation:
          "Validate against an allowlist of hosts and refuse internal addresses. This is a review prompt, not a confirmed vulnerability.",
      });
    }
  }
}

function checkMisconfiguration(
  endpoints: readonly EndpointConfig[],
  results: readonly TestCaseRunResult[],
  findings: ApiSecurityFinding[]
): void {
  const byId = new Map(endpoints.map((entry) => [entry.id, entry]));
  const reported = new Set<string>();
  for (const result of results) {
    const headers = result.response?.headers;
    if (!headers) continue;
    const endpoint = byId.get(result.endpointId);
    const context = endpoint
      ? { endpointId: endpoint.id, operation: operationOf(endpoint) }
      : {};

    for (const expected of EXPECTED_HEADERS) {
      if (headerValue(headers, expected.name) !== undefined) continue;
      const key = `${result.endpointId}:${expected.name}`;
      if (reported.has(key)) continue;
      reported.add(key);
      findings.push({
        category: "API8:misconfiguration",
        severity: "low",
        ...context,
        detail: `Response is missing ${expected.name}.`,
        remediation: expected.remediation,
      });
    }

    for (const disclosing of DISCLOSING_HEADERS) {
      const value = headerValue(headers, disclosing);
      if (value === undefined) continue;
      const key = `${result.endpointId}:${disclosing}`;
      if (reported.has(key)) continue;
      reported.add(key);
      findings.push({
        category: "API8:misconfiguration",
        severity: "low",
        ...context,
        detail: `Response advertises the stack via ${disclosing}: ${value}.`,
        remediation: `Remove the ${disclosing} header — it helps an attacker choose an exploit and helps nobody else.`,
      });
    }

    const cors = headerValue(headers, "access-control-allow-origin");
    const credentials = headerValue(headers, "access-control-allow-credentials");
    if (cors === "*" && credentials?.toLowerCase() === "true") {
      const key = `${result.endpointId}:cors`;
      if (!reported.has(key)) {
        reported.add(key);
        findings.push({
          category: "API8:misconfiguration",
          severity: "high",
          ...context,
          // Browsers reject this pairing, which means it is both broken and a
          // sign that nobody reviewed the CORS policy.
          detail: "CORS allows any origin while also allowing credentials.",
          remediation: "Echo a specific allowed origin instead of `*` when credentials are permitted.",
        });
      }
    }
  }
}

function checkInventory(
  endpoints: readonly EndpointConfig[],
  results: readonly TestCaseRunResult[],
  findings: ApiSecurityFinding[]
): void {
  for (const endpoint of endpoints) {
    if ((endpoint.responseDefinitions ?? []).length > 0) continue;
    const exercised = results.some((result) => result.endpointId === endpoint.id);
    if (!exercised) continue;
    findings.push({
      category: "API9:inventory",
      severity: "low",
      endpointId: endpoint.id,
      operation: operationOf(endpoint),
      detail: "This endpoint is reachable but documents no responses.",
      remediation:
        "Document it or retire it. An endpoint nobody documented is one nobody reviews.",
    });
  }
}

export function runApiSecurityChecks(input: {
  endpoints: readonly EndpointConfig[];
  runs: readonly ApiTestRun[];
}): ApiSecurityReport {
  const results = input.runs.flatMap((run) => run.results);
  const withResponses = results.filter((result) => result.response);
  const findings: ApiSecurityFinding[] = [];
  const notAssessed: ApiSecurityReport["notAssessed"] = [];

  // Documentation-only categories work without a run; evidence-based ones do
  // not, and saying which is which is the difference between "clean" and
  // "unexamined".
  checkResourceConsumption(input.endpoints, findings);
  checkSsrf(input.endpoints, findings);

  if (withResponses.length === 0) {
    for (const category of [
      "API2:authentication",
      "API3:property-exposure",
      "API8:misconfiguration",
      "API9:inventory",
    ] as ApiSecurityCategory[]) {
      notAssessed.push({
        category,
        reason: "No run has produced a response to inspect.",
      });
    }
  } else {
    checkAuthentication(input.endpoints, withResponses, findings);
    checkPropertyExposure(input.endpoints, withResponses, findings);
    checkMisconfiguration(input.endpoints, withResponses, findings);
    checkInventory(input.endpoints, withResponses, findings);
  }

  if (input.endpoints.length === 0) {
    notAssessed.push({
      category: "API4:resource-consumption",
      reason: "No endpoint is configured for this backend.",
    });
  }

  const assessed = API_SECURITY_CATEGORIES.filter(
    (category) => !notAssessed.some((entry) => entry.category === category)
  );
  const counts = { high: 0, medium: 0, low: 0 };
  for (const finding of findings) counts[finding.severity] += 1;

  return {
    schemaVersion: 1,
    findings: findings.sort(
      (left, right) =>
        compareCodeUnits(left.category, right.category) ||
        compareCodeUnits(left.detail, right.detail)
    ),
    assessed,
    notAssessed,
    counts,
  };
}
