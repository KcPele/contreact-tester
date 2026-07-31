import type {
  EndpointConfig,
  EndpointParameterDefinition,
  EndpointResponseDefinition,
  HttpMethod,
} from "@/lib/endpoints/types";
import { ratioBasisPoints } from "./analytics-numbers";
import { compareCodeUnits } from "./deterministic-order";
import {
  SPEC_QUALITY_RULES,
  type SpecQualityRule,
  type SpecQualityRuleId,
  type SpecQualitySeverity,
} from "./spec-quality-rules";

/**
 * Lint the documentation before trusting it to generate tests.
 *
 * Generating from an incomplete spec produces confident, incomplete coverage:
 * every generated case passes, the percentage looks healthy, and nothing was
 * ever written for the statuses the spec forgot to declare. Spec quality bounds
 * coverage, so it is scored beside it rather than buried at import time.
 *
 * A rule that cannot apply to an operation is excluded from that operation's
 * denominator. Penalising a GET for not documenting a request body would make
 * the score a measure of shape rather than quality.
 */

export type { SpecQualityRule, SpecQualityRuleId, SpecQualitySeverity };
export { SPEC_QUALITY_RULES };

export type SpecQualityFinding = {
  ruleId: SpecQualityRuleId;
  severity: SpecQualitySeverity;
  endpointId: string;
  endpointName: string;
  method: HttpMethod;
  path: string;
  message: string;
  hint: string;
};

export type SpecQualityEndpointScore = {
  endpointId: string;
  endpointName: string;
  method: HttpMethod;
  path: string;
  scoreBasisPoints: number | null;
  applicableRules: number;
  failedRules: number;
  /** Checklist statuses this operation should document but does not. */
  undocumentedStatuses: number[];
};

export type SpecQualityRuleSummary = {
  ruleId: SpecQualityRuleId;
  severity: SpecQualitySeverity;
  title: string;
  applicable: number;
  failures: number;
};

export type SpecQualityGrade = "excellent" | "good" | "fair" | "poor" | "unknown";

export type SpecQualityReport = {
  schemaVersion: 1;
  endpointCount: number;
  /** Weighted pass ratio across every applicable rule, null with no endpoints. */
  scoreBasisPoints: number | null;
  grade: SpecQualityGrade;
  findings: SpecQualityFinding[];
  endpoints: SpecQualityEndpointScore[];
  rules: SpecQualityRuleSummary[];
  counts: Record<SpecQualitySeverity, number>;
};

/** An error is three times a hint, so a missing schema outweighs a missing description. */
const SEVERITY_WEIGHT: Record<SpecQualitySeverity, number> = {
  error: 3,
  warning: 2,
  info: 1,
};

export const SPEC_QUALITY_GRADE_FLOORS: Array<{ grade: SpecQualityGrade; basisPoints: number }> = [
  { grade: "excellent", basisPoints: 9_000 },
  { grade: "good", basisPoints: 7_500 },
  { grade: "fair", basisPoints: 5_000 },
];

export function specQualityGrade(scoreBasisPoints: number | null): SpecQualityGrade {
  if (scoreBasisPoints === null) return "unknown";
  return (
    SPEC_QUALITY_GRADE_FLOORS.find((band) => scoreBasisPoints >= band.basisPoints)?.grade ?? "poor"
  );
}

/**
 * The checklist from the delivery plan, narrowed to what an operation can
 * plausibly return. A success alternative group counts as documented when any
 * one of its members is documented — a DELETE that returns 204 has not skipped
 * documenting 200.
 */
const SUCCESS_ALTERNATIVES: Partial<Record<HttpMethod, number[]>> = {
  GET: [200],
  POST: [200, 201, 202],
  PUT: [200, 201, 204],
  PATCH: [200, 204],
  DELETE: [200, 202, 204],
  HEAD: [200],
  OPTIONS: [200, 204],
};

const CHECKLIST_BY_METHOD: Record<HttpMethod, number[]> = {
  GET: [400, 401, 403, 404, 500],
  POST: [400, 401, 403, 409, 422, 500],
  PUT: [400, 401, 403, 404, 409, 422, 500],
  PATCH: [400, 401, 403, 404, 409, 422, 500],
  DELETE: [401, 403, 404, 500],
  HEAD: [401, 403, 404],
  OPTIONS: [],
};

export function pathTemplate(url: string): string {
  const withoutOrigin = url.replace(/^[a-z][a-z\d+.-]*:\/\/[^/]+/i, "");
  const withoutQuery = withoutOrigin.split("?")[0] ?? "";
  return withoutQuery.length > 0 ? withoutQuery : url;
}

export function pathParameterNames(url: string): string[] {
  return [...pathTemplate(url).matchAll(/\{([^{}/]+)\}/g)].map((match) => match[1]);
}

function documentedStatuses(endpoint: EndpointConfig): number[] {
  return [
    ...new Set(
      (endpoint.responseDefinitions ?? [])
        .map((definition) => definition.status.trim())
        .filter((status) => /^[1-5]\d{2}$/.test(status))
        .map(Number)
    ),
  ].sort((left, right) => left - right);
}

function documentedClasses(endpoint: EndpointConfig): Set<string> {
  return new Set(
    (endpoint.responseDefinitions ?? [])
      .map((definition) => definition.status.trim().toLowerCase())
      .filter((status) => /^[1-5]xx$/.test(status))
  );
}

function statusIsDocumented(endpoint: EndpointConfig, status: number): boolean {
  if (documentedStatuses(endpoint).includes(status)) return true;
  return documentedClasses(endpoint).has(`${Math.floor(status / 100)}xx`);
}

export function undocumentedChecklistStatuses(endpoint: EndpointConfig): number[] {
  return CHECKLIST_BY_METHOD[endpoint.method].filter(
    (status) => !statusIsDocumented(endpoint, status)
  );
}

function hasSuccessResponse(endpoint: EndpointConfig): boolean {
  const alternatives = SUCCESS_ALTERNATIVES[endpoint.method] ?? [200];
  return (
    alternatives.some((status) => statusIsDocumented(endpoint, status)) ||
    documentedStatuses(endpoint).some((status) => status >= 200 && status < 300)
  );
}

function successResponses(endpoint: EndpointConfig): EndpointResponseDefinition[] {
  return (endpoint.responseDefinitions ?? []).filter((definition) => {
    const status = Number(definition.status.trim());
    return Number.isInteger(status) && status >= 200 && status < 300;
  });
}

/** 204, 205, and 304 are defined as bodiless, so a missing schema is correct. */
function carriesBody(definition: EndpointResponseDefinition): boolean {
  const status = Number(definition.status.trim());
  return ![204, 205, 304].includes(status);
}

function schemaHasType(schema: unknown): boolean {
  if (schema === null || typeof schema !== "object" || Array.isArray(schema)) return false;
  const node = schema as Record<string, unknown>;
  if (typeof node.type === "string" || Array.isArray(node.type)) return true;
  return ["oneOf", "anyOf", "allOf", "$ref", "properties", "items", "enum"].some(
    (key) => node[key] !== undefined
  );
}

function objectWithoutProperties(schema: unknown): boolean {
  if (schema === null || typeof schema !== "object" || Array.isArray(schema)) return false;
  const node = schema as Record<string, unknown>;
  if (node.type !== "object") return false;
  const properties = node.properties;
  const hasProperties =
    properties !== null && typeof properties === "object" && Object.keys(properties).length > 0;
  return !hasProperties && node.additionalProperties === undefined && node.$ref === undefined;
}

function bodyMethod(method: HttpMethod): boolean {
  return method === "POST" || method === "PUT" || method === "PATCH";
}

function parameters(endpoint: EndpointConfig): EndpointParameterDefinition[] {
  return endpoint.parameterDefinitions ?? [];
}

type RuleOutcome = { applicable: boolean; failed: boolean; message?: string };

function evaluateRule(rule: SpecQualityRule, endpoint: EndpointConfig): RuleOutcome {
  const responses = endpoint.responseDefinitions ?? [];
  switch (rule.id) {
    case "path-parameter-declared": {
      const declared = new Set(
        parameters(endpoint)
          .filter((parameter) => parameter.location === "path")
          .map((parameter) => parameter.name)
      );
      const missing = pathParameterNames(endpoint.url).filter((name) => !declared.has(name));
      if (pathParameterNames(endpoint.url).length === 0) return { applicable: false, failed: false };
      return missing.length === 0
        ? { applicable: true, failed: false }
        : {
            applicable: true,
            failed: true,
            message: `Path template uses ${missing.map((name) => `{${name}}`).join(", ")} but declares no matching path parameter.`,
          };
    }
    case "parameter-schema": {
      const untyped = parameters(endpoint).filter((parameter) => !schemaHasType(parameter.schema));
      if (parameters(endpoint).length === 0) return { applicable: false, failed: false };
      return untyped.length === 0
        ? { applicable: true, failed: false }
        : {
            applicable: true,
            failed: true,
            message: `${untyped.length} parameter(s) have no typed schema: ${untyped
              .map((parameter) => parameter.name)
              .sort(compareCodeUnits)
              .join(", ")}.`,
          };
    }
    case "parameter-description": {
      const undescribed = parameters(endpoint).filter(
        (parameter) => (parameter.description ?? "").trim().length === 0
      );
      if (parameters(endpoint).length === 0) return { applicable: false, failed: false };
      return undescribed.length === 0
        ? { applicable: true, failed: false }
        : {
            applicable: true,
            failed: true,
            message: `${undescribed.length} parameter(s) have no description.`,
          };
    }
    case "request-body-documented": {
      if (!bodyMethod(endpoint.method)) return { applicable: false, failed: false };
      return endpoint.requestBodyDefinition
        ? { applicable: true, failed: false }
        : {
            applicable: true,
            failed: true,
            message: `${endpoint.method} documents no request body.`,
          };
    }
    case "request-body-schema": {
      if (!endpoint.requestBodyDefinition) return { applicable: false, failed: false };
      return schemaHasType(endpoint.requestBodyDefinition.schema)
        ? { applicable: true, failed: false }
        : {
            applicable: true,
            failed: true,
            message: "The request body has no typed schema, so generated payloads are guesses.",
          };
    }
    case "response-documented":
      return responses.length > 0
        ? { applicable: true, failed: false }
        : { applicable: true, failed: true, message: "No response is documented at all." };
    case "success-response-documented": {
      if (responses.length === 0) return { applicable: false, failed: false };
      return hasSuccessResponse(endpoint)
        ? { applicable: true, failed: false }
        : {
            applicable: true,
            failed: true,
            message: "No 2xx response is documented, so there is nothing to assert on success.",
          };
    }
    case "response-schema": {
      const withBody = successResponses(endpoint).filter(carriesBody);
      if (withBody.length === 0) return { applicable: false, failed: false };
      const missing = withBody.filter((definition) => !schemaHasType(definition.schema));
      return missing.length === 0
        ? { applicable: true, failed: false }
        : {
            applicable: true,
            failed: true,
            message: `${missing.map((definition) => definition.status).join(", ")} document no response schema.`,
          };
    }
    case "response-schema-properties": {
      const empty = successResponses(endpoint).filter((definition) =>
        objectWithoutProperties(definition.schema)
      );
      if (successResponses(endpoint).length === 0) return { applicable: false, failed: false };
      return empty.length === 0
        ? { applicable: true, failed: false }
        : {
            applicable: true,
            failed: true,
            message: `${empty
              .map((definition) => definition.status)
              .join(", ")} declare an object with no properties, which documents nothing.`,
          };
    }
    case "response-description": {
      if (responses.length === 0) return { applicable: false, failed: false };
      const undescribed = responses.filter(
        (definition) => (definition.description ?? "").trim().length === 0
      );
      return undescribed.length === 0
        ? { applicable: true, failed: false }
        : {
            applicable: true,
            failed: true,
            message: `${undescribed.length} response(s) have no description.`,
          };
    }
    case "response-example": {
      if (responses.length === 0) return { applicable: false, failed: false };
      return responses.some((definition) => (definition.example ?? "").trim().length > 0)
        ? { applicable: true, failed: false }
        : {
            applicable: true,
            failed: true,
            message: "No response carries an example, so generated bodies cannot be realistic.",
          };
    }
    case "error-responses-documented": {
      const checklist = CHECKLIST_BY_METHOD[endpoint.method];
      if (checklist.length === 0) return { applicable: false, failed: false };
      const missing = undocumentedChecklistStatuses(endpoint);
      return missing.length === 0
        ? { applicable: true, failed: false }
        : {
            applicable: true,
            failed: true,
            message: `Undocumented on the checklist: ${missing.join(", ")}.`,
          };
    }
  }
}

export type SpecQualityOptions = {
  /**
   * Rules to leave out entirely — neither scored nor reported.
   *
   * The portable project format deliberately drops descriptions and examples,
   * so a headless lint that scored them would report a documentation gap the
   * source spec does not have.
   */
  skipRules?: readonly SpecQualityRuleId[];
};

function scoreEndpoint(
  endpoint: EndpointConfig,
  rules: readonly SpecQualityRule[]
): {
  score: SpecQualityEndpointScore;
  findings: SpecQualityFinding[];
  outcomes: Array<{ rule: SpecQualityRule; outcome: RuleOutcome }>;
} {
  const findings: SpecQualityFinding[] = [];
  const outcomes: Array<{ rule: SpecQualityRule; outcome: RuleOutcome }> = [];
  let earned = 0;
  let possible = 0;
  let applicableRules = 0;
  let failedRules = 0;

  for (const rule of rules) {
    const outcome = evaluateRule(rule, endpoint);
    outcomes.push({ rule, outcome });
    if (!outcome.applicable) continue;
    applicableRules += 1;
    const weight = SEVERITY_WEIGHT[rule.severity];
    possible += weight;
    if (outcome.failed) {
      failedRules += 1;
      findings.push({
        ruleId: rule.id,
        severity: rule.severity,
        endpointId: endpoint.id,
        endpointName: endpoint.name,
        method: endpoint.method,
        path: pathTemplate(endpoint.url),
        message: outcome.message ?? rule.title,
        hint: rule.hint,
      });
    } else {
      earned += weight;
    }
  }

  return {
    score: {
      endpointId: endpoint.id,
      endpointName: endpoint.name,
      method: endpoint.method,
      path: pathTemplate(endpoint.url),
      scoreBasisPoints: possible === 0 ? null : ratioBasisPoints(earned, possible),
      applicableRules,
      failedRules,
      undocumentedStatuses: undocumentedChecklistStatuses(endpoint),
    },
    findings,
    outcomes,
  };
}

export function lintSpecQuality(
  endpoints: readonly EndpointConfig[],
  options: SpecQualityOptions = {}
): SpecQualityReport {
  const skipped = new Set(options.skipRules ?? []);
  const rules = SPEC_QUALITY_RULES.filter((rule) => !skipped.has(rule.id));
  const findings: SpecQualityFinding[] = [];
  const scores: SpecQualityEndpointScore[] = [];
  const ruleTotals = new Map<SpecQualityRuleId, { applicable: number; failures: number }>(
    rules.map((rule) => [rule.id, { applicable: 0, failures: 0 }])
  );
  let earned = 0;
  let possible = 0;

  const ordered = [...endpoints].sort((left, right) => compareCodeUnits(left.id, right.id));
  for (const endpoint of ordered) {
    const result = scoreEndpoint(endpoint, rules);
    scores.push(result.score);
    findings.push(...result.findings);
    for (const { rule, outcome } of result.outcomes) {
      if (!outcome.applicable) continue;
      const totals = ruleTotals.get(rule.id);
      if (!totals) continue;
      totals.applicable += 1;
      const weight = SEVERITY_WEIGHT[rule.severity];
      possible += weight;
      if (outcome.failed) totals.failures += 1;
      else earned += weight;
    }
  }

  const scoreBasisPoints = possible === 0 ? null : ratioBasisPoints(earned, possible);
  const counts = { error: 0, warning: 0, info: 0 };
  for (const finding of findings) counts[finding.severity] += 1;

  return {
    schemaVersion: 1,
    endpointCount: endpoints.length,
    scoreBasisPoints,
    grade: specQualityGrade(scoreBasisPoints),
    findings,
    endpoints: scores,
    rules: rules.map((rule) => ({
      ruleId: rule.id,
      severity: rule.severity,
      title: rule.title,
      applicable: ruleTotals.get(rule.id)?.applicable ?? 0,
      failures: ruleTotals.get(rule.id)?.failures ?? 0,
    })),
    counts,
  };
}

export function formatSpecQualityReport(report: SpecQualityReport): string {
  const lines = ["Spec quality", ""];
  if (report.scoreBasisPoints === null) {
    lines.push("  No endpoint documented anything a rule could check.");
    return lines.join("\n");
  }
  lines.push(
    `  Score ${(report.scoreBasisPoints / 100).toFixed(1)}% (${report.grade}) across ${report.endpointCount} endpoint(s)`,
    `  ${report.counts.error} error · ${report.counts.warning} warning · ${report.counts.info} info`,
    ""
  );
  for (const finding of report.findings) {
    lines.push(
      `  ${finding.severity.toUpperCase().padEnd(7)} ${finding.method} ${finding.path}`,
      `          ${finding.message}`,
      `          ${finding.hint}`
    );
  }
  return lines.join("\n");
}
