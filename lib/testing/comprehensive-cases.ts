import type { EndpointConfig, EndpointResponseDefinition } from "@/lib/endpoints/types";
import { stableHash } from "@/lib/swagger/hash";
import {
  generateEndpointBoundaryValues,
  type BoundaryGenerationOptions,
  type GeneratedBoundaryValue,
  type GenerationCategory,
} from "./generation/generate-endpoint-values";
import { generateRecommendedCases } from "./generate-cases";
import { validateJsonValue } from "./assertion-safety";
import {
  isCredentialBodyKey,
  isCredentialCookieName,
  isCredentialHeaderName,
  isCredentialQueryName,
} from "./credential-policy";
import type {
  AnyApiAssertion,
  AnyAssertionKind,
  ApiTestCase,
  AssertionConfigMap,
  DeclarativeApiAssertion,
  JsonValue,
  RequestMutation,
  RequestMutationTarget,
} from "./types";

export const comprehensiveCaseCategories = [
  "baseline",
  "authentication",
  "required-inputs",
  "valid-boundaries",
  "invalid-boundaries",
] as const;

export type ComprehensiveCaseCategory = typeof comprehensiveCaseCategories[number];

export type ComprehensiveGenerationOptions = {
  seed?: string | number;
  maxCases?: number;
  hasAuthentication?: boolean;
  categories?: Partial<Record<ComprehensiveCaseCategory, boolean>>;
  valueCategories?: BoundaryGenerationOptions["categories"];
  negativeStatusCodes?: number[];
  responseTimeLimitMs?: number;
  payloadSizeLimitBytes?: number;
  enableMutationCases?: boolean;
};

export type ComprehensiveCaseSkip = {
  category?: ComprehensiveCaseCategory | GenerationCategory;
  stableKey?: string;
  reason: string;
};

export type ComprehensiveGenerationResult = {
  seed: string;
  cases: ApiTestCase[];
  skipped: ComprehensiveCaseSkip[];
  generatedValueCount: number;
  truncated: boolean;
};

const GENERATED_AT = new Date(0).toISOString();
const DEFAULT_MAX_CASES = 120;
const HARD_MAX_CASES = 250;
const DEFAULT_RESPONSE_TIME_MS = 2_000;
const DEFAULT_PAYLOAD_BYTES = 1_048_576;
const DEFAULT_NEGATIVE_STATUSES = [400, 404, 409, 415, 422];
const SERVER_ERROR_STATUSES = Array.from({ length: 100 }, (_, index) => 500 + index);
const UNSAFE_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function caseId(endpointId: string, key: string): string {
  return `generated-${stableHash(`${endpointId}:comprehensive:${key}`)}`;
}

function assertionId(testCaseId: string, key: string): string {
  return `assertion-${stableHash(`${testCaseId}:comprehensive:${key}`)}`;
}

function assertion<Kind extends AnyAssertionKind>(
  testCaseId: string,
  key: string,
  kind: Kind,
  label: string,
  config: AssertionConfigMap[Kind]
): DeclarativeApiAssertion {
  return {
    id: assertionId(testCaseId, key),
    kind,
    label,
    enabled: true,
    config,
  } as DeclarativeApiAssertion;
}

function categoryEnabled(
  options: ComprehensiveGenerationOptions,
  category: ComprehensiveCaseCategory
): boolean {
  return options.categories?.[category] !== false;
}

function concreteResponses(endpoint: EndpointConfig): Array<EndpointResponseDefinition & { code: number }> {
  return (endpoint.responseDefinitions ?? [])
    .filter((response) => /^[1-5]\d{2}$/.test(response.status))
    .map((response) => ({ ...response, code: Number(response.status) }))
    .sort((left, right) => left.code - right.code);
}

function successResponse(endpoint: EndpointConfig) {
  return concreteResponses(endpoint).find(({ code }) => code >= 200 && code < 300);
}

function negativeResponse(endpoint: EndpointConfig, statuses: readonly number[]) {
  return concreteResponses(endpoint).find(({ code }) => statuses.includes(code));
}

function commonAssertions(
  testCaseId: string,
  response: (EndpointResponseDefinition & { code: number }) | undefined,
  responseTimeLimitMs: number,
  payloadSizeLimitBytes: number,
  includeStatusGuard = true
): AnyApiAssertion[] {
  const items: AnyApiAssertion[] = [];
  if (includeStatusGuard) {
    items.push(assertion(
      testCaseId,
      "no-unexpected-5xx",
      "status-not",
      "Does not return an unexpected server error",
      { statuses: SERVER_ERROR_STATUSES }
    ));
  }
  items.push(
    assertion(testCaseId, "response-time", "response-time-under", `Completes under ${responseTimeLimitMs} ms`, {
      maxMs: responseTimeLimitMs,
    }),
    assertion(testCaseId, "payload-size", "payload-size", `Payload is at most ${payloadSizeLimitBytes} bytes`, {
      operator: "lte",
      value: payloadSizeLimitBytes,
    })
  );
  if (response?.contentType) {
    items.push(assertion(testCaseId, "content-type", "content-type", `Returns ${response.contentType}`, {
      mediaType: response.contentType.split(";")[0].trim(),
    }));
  }
  if (response?.schema !== undefined && validateJsonValue(response.schema) === undefined) {
    items.push(assertion(testCaseId, "body-schema", "body-schema", `Matches the documented ${response.code} schema`, {
      schema: response.schema as never,
    }));
  }
  return items;
}

function withCommonAssertions(
  testCase: ApiTestCase,
  endpoint: EndpointConfig,
  responseTimeLimitMs: number,
  payloadSizeLimitBytes: number
): ApiTestCase {
  const response = testCase.requestVariant === "default"
    ? successResponse(endpoint)
    : negativeResponse(endpoint, DEFAULT_NEGATIVE_STATUSES);
  const existing = new Set(testCase.assertions.map(({ kind }) => kind));
  const additions = commonAssertions(
    testCase.id,
    response,
    responseTimeLimitMs,
    payloadSizeLimitBytes,
    !existing.has("status-not")
  ).filter(({ kind }) => !existing.has(kind));
  return { ...testCase, assertions: [...testCase.assertions, ...additions] };
}

function generatedMutationCase(
  endpoint: EndpointConfig,
  key: string,
  name: string,
  mutation: RequestMutation,
  expectedValidity: "valid" | "invalid",
  negativeStatuses: number[],
  responseTimeLimitMs: number,
  payloadSizeLimitBytes: number,
  enabled: boolean
): ApiTestCase {
  const id = caseId(endpoint.id, key);
  const response = expectedValidity === "valid"
    ? successResponse(endpoint)
    : negativeResponse(endpoint, negativeStatuses);
  const expected = expectedValidity === "valid"
    ? response
      ? assertion(id, "status", "status-equals", `Returns ${response.code}`, { status: response.code })
      : assertion(id, "status", "status-class", "Returns a successful status", { class: 2 })
    : assertion(id, "status", "status-in", "Rejects the invalid request", { statuses: negativeStatuses });
  return {
    id,
    endpointId: endpoint.id,
    name,
    description: expectedValidity === "valid"
      ? "Seeded schema-valid request value."
      : "Seeded schema-invalid request value; review before enabling.",
    enabled,
    requestVariant: "default",
    requestMutationPlan: { version: 1, mutations: [mutation] },
    assertions: [
      expected,
      ...commonAssertions(id, response, responseTimeLimitMs, payloadSizeLimitBytes),
    ],
    source: "generated",
    createdAt: GENERATED_AT,
    updatedAt: GENERATED_AT,
  };
}

function jsonValue(value: unknown): JsonValue | undefined {
  if (validateJsonValue(value) !== undefined) return undefined;
  try {
    return structuredClone(value) as JsonValue;
  } catch {
    return undefined;
  }
}

function bodyPath(schemaPath: string): Array<string | number> | undefined {
  if (schemaPath === "$") return [];
  if (!schemaPath.startsWith("$.")) return undefined;
  const source = schemaPath.slice(2).split(".");
  const result: Array<string | number> = [];
  for (let index = 0; index < source.length; index += 1) {
    const segment = source[index];
    if (segment === "properties") {
      const property = source[index + 1];
      if (!property || UNSAFE_KEYS.has(property)) return undefined;
      result.push(property);
      index += 1;
    } else if (segment === "items") {
      result.push(0);
    } else {
      return undefined;
    }
  }
  return result;
}

function mutationFromValue(value: GeneratedBoundaryValue): RequestMutation | undefined {
  const safeValue = jsonValue(value.value);
  if (safeValue === undefined) return undefined;
  let target: RequestMutationTarget;
  if (value.provenance.source === "parameter") {
    if (!value.provenance.location || !value.provenance.name) return undefined;
    if (
      isCredentialBodyKey(value.provenance.name) ||
      (value.provenance.location === "header" && isCredentialHeaderName(value.provenance.name)) ||
      (value.provenance.location === "query" && isCredentialQueryName(value.provenance.name)) ||
      (value.provenance.location === "cookie" && isCredentialCookieName(value.provenance.name))
    ) return undefined;
    target = { location: value.provenance.location, name: value.provenance.name };
  } else {
    const path = bodyPath(value.provenance.schemaPath);
    if (!path) return undefined;
    target = { location: "body", path };
  }
  return {
    id: `mutation-${stableHash(value.stableKey)}`,
    kind: "set",
    target,
    value: safeValue,
  };
}

function requiredBodyPaths(schema: unknown): Array<Array<string | number>> {
  const paths: Array<Array<string | number>> = [];
  function visit(value: unknown, prefix: Array<string | number>, depth: number) {
    if (depth > 5 || paths.length >= 50 || typeof value !== "object" || value === null || Array.isArray(value)) return;
    const record = value as Record<string, unknown>;
    const properties = typeof record.properties === "object" && record.properties !== null && !Array.isArray(record.properties)
      ? record.properties as Record<string, unknown>
      : {};
    const required = Array.isArray(record.required) ? record.required : [];
    for (const property of required) {
      if (typeof property !== "string" || property.length === 0 || property.length > 128 || UNSAFE_KEYS.has(property)) continue;
      const path = [...prefix, property];
      paths.push(path);
      visit(properties[property], path, depth + 1);
    }
  }
  visit(schema, [], 0);
  return paths;
}

function requiredCases(
  endpoint: EndpointConfig,
  negativeStatuses: number[],
  responseTimeLimitMs: number,
  payloadSizeLimitBytes: number,
  enabled: boolean
): ApiTestCase[] {
  const entries: Array<{ key: string; name: string; target: RequestMutationTarget }> = [];
  for (const parameter of endpoint.parameterDefinitions ?? []) {
    if (!parameter.required) continue;
    entries.push({
      key: `required:${parameter.location}:${parameter.name}`,
      name: `Missing required ${parameter.location}: ${parameter.name}`,
      target: { location: parameter.location, name: parameter.name },
    });
  }
  for (const path of requiredBodyPaths(endpoint.requestBodyDefinition?.schema)) {
    entries.push({
      key: `required:body:${path.join(".")}`,
      name: `Missing required body field: ${path.join(".")}`,
      target: { location: "body", path },
    });
  }
  return entries.map((entry) => generatedMutationCase(
    endpoint,
    entry.key,
    entry.name,
    {
      id: `mutation-${stableHash(`${endpoint.id}:${entry.key}`)}`,
      kind: "remove",
      target: entry.target,
    },
    "invalid",
    negativeStatuses,
    responseTimeLimitMs,
    payloadSizeLimitBytes,
    enabled
  ));
}

function positiveInteger(value: unknown, fallback: number, label: string, skipped: ComprehensiveCaseSkip[]): number {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value;
  if (value !== undefined) skipped.push({ reason: `Invalid ${label}; the safe default ${fallback} is used.` });
  return fallback;
}

function normalizedMaxCases(value: unknown, skipped: ComprehensiveCaseSkip[]): number {
  if (value === undefined) return DEFAULT_MAX_CASES;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > HARD_MAX_CASES) {
    skipped.push({ reason: `Invalid maximum case count; the hard ${HARD_MAX_CASES}-case limit is used.` });
    return HARD_MAX_CASES;
  }
  return value;
}

function normalizedNegativeStatuses(value: unknown): number[] {
  if (!Array.isArray(value)) return DEFAULT_NEGATIVE_STATUSES;
  const statuses = [...new Set(value.filter((status): status is number =>
    typeof status === "number" && Number.isInteger(status) && status >= 400 && status <= 499
  ))].sort((left, right) => left - right);
  return statuses.length > 0 ? statuses : DEFAULT_NEGATIVE_STATUSES;
}

export function generateComprehensiveCases(
  endpoint: EndpointConfig,
  options: ComprehensiveGenerationOptions = {}
): ComprehensiveGenerationResult {
  const skipped: ComprehensiveCaseSkip[] = [];
  const maxCases = normalizedMaxCases(options.maxCases, skipped);
  const responseTimeLimitMs = positiveInteger(
    options.responseTimeLimitMs,
    DEFAULT_RESPONSE_TIME_MS,
    "response-time limit",
    skipped
  );
  const payloadSizeLimitBytes = positiveInteger(
    options.payloadSizeLimitBytes,
    DEFAULT_PAYLOAD_BYTES,
    "payload-size limit",
    skipped
  );
  const negativeStatuses = normalizedNegativeStatuses(options.negativeStatusCodes);
  const enabled = options.enableMutationCases === true;
  const cases: ApiTestCase[] = [];

  if (categoryEnabled(options, "baseline")) {
    const baseline = generateRecommendedCases(endpoint, {
      hasAuthentication: false,
      responseTimeLimitMs,
    });
    cases.push(...baseline.cases
      .filter(({ name }) => name !== "Missing required input" && name !== "Missing authentication")
      .map((item) => withCommonAssertions(item, endpoint, responseTimeLimitMs, payloadSizeLimitBytes)));
    skipped.push(...baseline.skipped
      .filter(({ kind }) => kind !== "missing-required" && kind !== "missing-auth")
      .map((item) => ({ category: "baseline" as const, reason: item.reason })));
  }

  if (categoryEnabled(options, "authentication") && options.hasAuthentication) {
    const baseline = generateRecommendedCases(endpoint, {
      hasAuthentication: true,
      responseTimeLimitMs,
    }).cases.find(({ name }) => name === "Missing authentication");
    if (baseline) cases.push(withCommonAssertions(
      baseline,
      endpoint,
      responseTimeLimitMs,
      payloadSizeLimitBytes
    ));
  } else if (categoryEnabled(options, "authentication")) {
    skipped.push({ category: "authentication", reason: "Authentication testing was skipped because no authentication flow is configured." });
  }

  if (categoryEnabled(options, "required-inputs")) {
    cases.push(...requiredCases(
      endpoint,
      negativeStatuses,
      responseTimeLimitMs,
      payloadSizeLimitBytes,
      enabled
    ));
  }

  const generated = generateEndpointBoundaryValues(endpoint, {
    seed: options.seed,
    categories: options.valueCategories,
    limits: { maxValues: HARD_MAX_CASES },
  });
  for (const value of generated.values) {
    const category: ComprehensiveCaseCategory = value.expectedValidity === "valid"
      ? "valid-boundaries"
      : "invalid-boundaries";
    if (!categoryEnabled(options, category)) continue;
    const mutation = mutationFromValue(value);
    if (!mutation) {
      skipped.push({
        category: value.category,
        stableKey: value.stableKey,
        reason: `Boundary ${value.variant} could not be represented as a safe structural request mutation.`,
      });
      continue;
    }
    const target = value.provenance.source === "parameter"
      ? `${value.provenance.location} ${value.provenance.name}`
      : `body ${value.provenance.schemaPath}`;
    cases.push(generatedMutationCase(
      endpoint,
      `boundary:${value.stableKey}`,
      `${value.expectedValidity === "valid" ? "Valid" : "Invalid"} ${target}: ${value.variant}`,
      mutation,
      value.expectedValidity,
      negativeStatuses,
      responseTimeLimitMs,
      payloadSizeLimitBytes,
      enabled
    ));
  }
  skipped.push(...generated.skips.map((item) => ({
    category: item.category,
    stableKey: item.stableKey,
    reason: item.reason,
  })));

  const uniqueCases = [...new Map(cases.map((item) => [item.id, item])).values()];
  const truncated = uniqueCases.length > maxCases;
  if (truncated) {
    skipped.push({ reason: `Generation reached the configured ${maxCases}-case limit; narrow categories or raise the limit to preview more cases.` });
  }
  return {
    seed: generated.seed,
    cases: uniqueCases.slice(0, maxCases),
    skipped,
    generatedValueCount: generated.values.length,
    truncated,
  };
}
