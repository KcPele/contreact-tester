import type { EndpointConfig, EndpointResponseDefinition } from "@/lib/endpoints/types";
import { compareCodeUnits } from "./deterministic-order";
import type { ApiTestRun, JsonObject, TestCaseRunResult } from "./types";

/**
 * Drift no schema assertion catches.
 *
 * A schema assertion checks what someone thought to assert. This checks the
 * opposite direction — everything the API did that the spec never documented:
 * an undeclared status, a content type nobody wrote down, a field that appeared
 * without a schema change. Those are exactly the changes that break a consumer
 * silently, because no test was ever written for behaviour nobody documented.
 *
 * An endpoint with no documentation is reported as **unchecked**, never as
 * clean. Silence in a spec is not a guarantee.
 */

export const UNDOCUMENTED_FINDING_KINDS = [
  "undocumented-status",
  "undocumented-content-type",
  "undocumented-field",
  "missing-documented-field",
] as const;

export type UndocumentedFindingKind = (typeof UNDOCUMENTED_FINDING_KINDS)[number];

export type UndocumentedFinding = {
  kind: UndocumentedFindingKind;
  endpointId: string;
  testCaseId: string;
  testCaseName: string;
  /** Observed response status the finding was taken from. */
  status: number;
  /** Dotted body path for field findings. */
  path?: string;
  detail: string;
};

export type UndocumentedBehaviourReport = {
  schemaVersion: 1;
  findings: UndocumentedFinding[];
  /** Results compared against documentation. */
  checked: number;
  /** Results skipped because the endpoint documents nothing to compare against. */
  unchecked: number;
  /** Endpoint ids that documented nothing, so the gap is nameable work. */
  undocumentedEndpointIds: string[];
};

export type UndocumentedAnalysisInput = {
  endpoints: readonly EndpointConfig[];
  run: ApiTestRun;
  limits?: Partial<UndocumentedAnalysisLimits>;
};

export type UndocumentedAnalysisLimits = {
  /** Field findings per result, so one wrong response cannot flood a report. */
  maxFieldFindingsPerResult: number;
  maxDepth: number;
  maxNodes: number;
  /** Array elements inspected per array; a list repeats the same shape. */
  maxArrayItems: number;
};

export const DEFAULT_UNDOCUMENTED_LIMITS: UndocumentedAnalysisLimits = {
  maxFieldFindingsPerResult: 20,
  maxDepth: 6,
  maxNodes: 500,
  maxArrayItems: 3,
};

export const UNDOCUMENTED_FINDING_LABELS: Record<UndocumentedFindingKind, string> = {
  "undocumented-status": "Undocumented status",
  "undocumented-content-type": "Undocumented content type",
  "undocumented-field": "Undocumented field",
  "missing-documented-field": "Missing documented field",
};

function record(value: unknown): JsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : undefined;
}

/** `200`, `2XX`, and `default` are all legal OpenAPI response keys. */
function statusMatches(documented: string, status: number): boolean {
  const key = documented.trim().toLowerCase();
  if (key === "default") return true;
  if (/^[1-5]\d{2}$/.test(key)) return Number(key) === status;
  if (/^[1-5]xx$/.test(key)) return Math.floor(status / 100) === Number(key[0]);
  return false;
}

/**
 * `default` documents a fallback, not a specific status. Treating it as a match
 * for a status check would let a spec declare `default` once and claim every
 * status is documented, which is the drift this module exists to catch.
 */
function documentsStatusExplicitly(documented: string, status: number): boolean {
  const key = documented.trim().toLowerCase();
  return key !== "default" && statusMatches(key, status);
}

function definitionFor(
  definitions: readonly EndpointResponseDefinition[],
  status: number
): EndpointResponseDefinition | undefined {
  return (
    definitions.find((entry) => /^[1-5]\d{2}$/.test(entry.status.trim()) && Number(entry.status) === status) ??
    definitions.find((entry) => statusMatches(entry.status, status))
  );
}

function mediaType(value: string | undefined): string | undefined {
  const first = value?.split(";")[0]?.trim().toLowerCase();
  return first && first.length > 0 ? first : undefined;
}

function headerValue(
  headers: Record<string, string> | undefined,
  name: string
): string | undefined {
  if (!headers) return undefined;
  const target = name.toLowerCase();
  const key = Object.keys(headers).find((entry) => entry.toLowerCase() === target);
  return key === undefined ? undefined : headers[key];
}

type SchemaWalkState = {
  findings: UndocumentedFinding[];
  nodes: number;
  limits: UndocumentedAnalysisLimits;
};

function joinPath(parent: string, segment: string): string {
  return parent.length === 0 ? segment : `${parent}.${segment}`;
}

/**
 * Unions describe alternatives, so a field present in any branch is documented.
 * Flattening them here keeps the walk simple and avoids reporting a field that
 * a `oneOf` branch legitimately declares.
 */
function mergedProperties(schema: JsonObject): {
  properties: JsonObject;
  required: string[];
  closed: boolean;
  branched: boolean;
} {
  const properties: JsonObject = {};
  const required: string[] = [];
  let closed = false;
  let branched = false;
  const visit = (node: JsonObject, top: boolean): void => {
    const own = record(node.properties);
    if (own) Object.assign(properties, own);
    if (Array.isArray(node.required)) {
      for (const entry of node.required) if (typeof entry === "string") required.push(entry);
    }
    if (top && node.additionalProperties === false) closed = true;
    for (const key of ["oneOf", "anyOf", "allOf"] as const) {
      const branches = node[key];
      if (!Array.isArray(branches)) continue;
      if (key !== "allOf") branched = true;
      for (const branch of branches) {
        const nested = record(branch);
        if (nested) visit(nested, false);
      }
    }
  };
  visit(schema, true);
  return { properties, required: [...new Set(required)], closed, branched };
}

function walk(
  value: unknown,
  schema: unknown,
  path: string,
  depth: number,
  state: SchemaWalkState,
  context: { endpointId: string; testCaseId: string; testCaseName: string; status: number }
): void {
  if (state.findings.length >= state.limits.maxFieldFindingsPerResult) return;
  if (depth > state.limits.maxDepth) return;
  state.nodes += 1;
  if (state.nodes > state.limits.maxNodes) return;

  const node = record(schema);
  if (!node) return;

  if (Array.isArray(value)) {
    const items = node.items;
    if (items === undefined) return;
    for (const [index, item] of value.slice(0, state.limits.maxArrayItems).entries()) {
      walk(item, items, joinPath(path, String(index)), depth + 1, state, context);
    }
    return;
  }

  const object = record(value);
  if (!object) return;

  const { properties, required, closed, branched } = mergedProperties(node);
  const documented = new Set(Object.keys(properties));

  // An open schema documents that extra fields are allowed, so an extra field
  // is not drift. Only a closed schema, or one that lists properties without
  // permitting more, makes an undeclared field a finding.
  const reportExtra = closed || (documented.size > 0 && node.additionalProperties === undefined && !branched);
  if (reportExtra) {
    for (const key of Object.keys(object).sort(compareCodeUnits)) {
      if (documented.has(key)) continue;
      if (state.findings.length >= state.limits.maxFieldFindingsPerResult) return;
      state.findings.push({
        kind: "undocumented-field",
        endpointId: context.endpointId,
        testCaseId: context.testCaseId,
        testCaseName: context.testCaseName,
        status: context.status,
        path: joinPath(path, key),
        detail: `The response returned "${joinPath(path, key)}", which the ${context.status} schema does not document.`,
      });
    }
  }

  for (const key of required.slice().sort(compareCodeUnits)) {
    if (Object.prototype.hasOwnProperty.call(object, key)) continue;
    if (state.findings.length >= state.limits.maxFieldFindingsPerResult) return;
    state.findings.push({
      kind: "missing-documented-field",
      endpointId: context.endpointId,
      testCaseId: context.testCaseId,
      testCaseName: context.testCaseName,
      status: context.status,
      path: joinPath(path, key),
      detail: `The ${context.status} schema requires "${joinPath(path, key)}", which the response did not return.`,
    });
  }

  for (const key of Object.keys(object).sort(compareCodeUnits)) {
    const child = properties[key];
    if (child === undefined) continue;
    walk(object[key], child, joinPath(path, key), depth + 1, state, context);
  }
}

function analyzeResult(
  result: TestCaseRunResult,
  endpoint: EndpointConfig,
  limits: UndocumentedAnalysisLimits
): UndocumentedFinding[] {
  const response = result.response;
  if (!response) return [];
  const definitions = endpoint.responseDefinitions ?? [];
  const context = {
    endpointId: endpoint.id,
    testCaseId: result.testCaseId,
    testCaseName: result.testCaseName,
    status: response.status,
  };

  const explicit = definitions.some((entry) => documentsStatusExplicitly(entry.status, response.status));
  if (!explicit) {
    return [
      {
        kind: "undocumented-status",
        ...context,
        detail: `The endpoint returned ${response.status}, which is not documented. Documented: ${
          definitions.map((entry) => entry.status).sort(compareCodeUnits).join(", ") || "none"
        }.`,
      },
    ];
  }

  const definition = definitionFor(definitions, response.status);
  const findings: UndocumentedFinding[] = [];
  const documentedType = mediaType(definition?.contentType);
  const actualType = mediaType(headerValue(response.headers, "content-type"));
  if (documentedType && actualType && documentedType !== actualType) {
    findings.push({
      kind: "undocumented-content-type",
      ...context,
      detail: `The ${response.status} response is documented as ${documentedType} but returned ${actualType}.`,
    });
  }

  if (definition?.schema !== undefined) {
    const state: SchemaWalkState = { findings: [], nodes: 0, limits };
    walk(response.body, definition.schema, "", 0, state, context);
    findings.push(...state.findings);
  }
  return findings;
}

export function analyzeUndocumentedBehaviour(
  input: UndocumentedAnalysisInput
): UndocumentedBehaviourReport {
  const limits = { ...DEFAULT_UNDOCUMENTED_LIMITS, ...input.limits };
  const endpoints = new Map(input.endpoints.map((endpoint) => [endpoint.id, endpoint]));
  const findings: UndocumentedFinding[] = [];
  const undocumentedEndpointIds = new Set<string>();
  let checked = 0;
  let unchecked = 0;

  for (const result of input.run.results) {
    if (!result.response) continue;
    const endpoint = endpoints.get(result.endpointId);
    if (!endpoint || (endpoint.responseDefinitions ?? []).length === 0) {
      unchecked += 1;
      undocumentedEndpointIds.add(result.endpointId);
      continue;
    }
    checked += 1;
    findings.push(...analyzeResult(result, endpoint, limits));
  }

  return {
    schemaVersion: 1,
    findings,
    checked,
    unchecked,
    undocumentedEndpointIds: [...undocumentedEndpointIds].sort(compareCodeUnits),
  };
}

export function countByKind(
  report: UndocumentedBehaviourReport
): Record<UndocumentedFindingKind, number> {
  const counts = {
    "undocumented-status": 0,
    "undocumented-content-type": 0,
    "undocumented-field": 0,
    "missing-documented-field": 0,
  };
  for (const finding of report.findings) counts[finding.kind] += 1;
  return counts;
}

export function formatUndocumentedReport(report: UndocumentedBehaviourReport): string[] {
  if (report.findings.length === 0 && report.unchecked === 0) return [];
  const lines = ["", "  Undocumented behaviour"];
  for (const finding of report.findings) {
    lines.push(`    ${UNDOCUMENTED_FINDING_LABELS[finding.kind]}  ${finding.testCaseName}`);
    lines.push(`      ${finding.detail}`);
  }
  if (report.findings.length === 0) lines.push("    Nothing undocumented in the responses that could be checked.");
  if (report.unchecked > 0) {
    lines.push(
      `    ${report.unchecked} response(s) could not be checked — ${report.undocumentedEndpointIds.length} endpoint(s) document no responses.`
    );
  }
  return lines;
}
