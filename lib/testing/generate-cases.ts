import type { EndpointConfig, EndpointResponseDefinition } from "@/lib/endpoints/types";
import { stableHash } from "@/lib/swagger/hash";
import type { ApiAssertion, ApiTestCase } from "./types";

export type GeneratedCaseKind =
  | "happy-path"
  | "response-time"
  | "documented-status"
  | "body-example"
  | "missing-auth"
  | "missing-required";

export type GeneratedCaseSkip = {
  kind: GeneratedCaseKind;
  reason: string;
};

export type GenerateCasesOptions = {
  hasAuthentication?: boolean;
  responseTimeLimitMs?: number;
};

export type GeneratedCasesResult = {
  cases: ApiTestCase[];
  skipped: GeneratedCaseSkip[];
};

const GENERATED_AT = new Date(0).toISOString();
const DEFAULT_RESPONSE_TIME_MS = 2_000;
const ALL_SUCCESS_STATUSES = Array.from({ length: 100 }, (_, index) => index + 200);

function caseId(endpointId: string, key: string): string {
  return `generated-${stableHash(`${endpointId}:${key}`)}`;
}

function assertionId(testCaseId: string, key: string): string {
  return `assertion-${stableHash(`${testCaseId}:${key}`)}`;
}

function assertion(
  testCaseId: string,
  key: string,
  value: Omit<ApiAssertion, "id" | "enabled">
): ApiAssertion {
  return {
    ...value,
    id: assertionId(testCaseId, key),
    enabled: true,
  };
}

function generatedCase(
  endpoint: EndpointConfig,
  key: string,
  name: string,
  requestVariant: ApiTestCase["requestVariant"],
  assertions: (testCaseId: string) => ApiAssertion[]
): ApiTestCase {
  const id = caseId(endpoint.id, key);
  return {
    id,
    endpointId: endpoint.id,
    name,
    enabled: true,
    requestVariant,
    assertions: assertions(id),
    source: "generated",
    createdAt: GENERATED_AT,
    updatedAt: GENERATED_AT,
  };
}

function concreteResponses(
  definitions: EndpointResponseDefinition[] | undefined
): Array<EndpointResponseDefinition & { statusCode: number }> {
  const seen = new Set<number>();
  return (definitions ?? [])
    .flatMap((definition) => {
      if (!/^[1-5]\d{2}$/.test(definition.status)) return [];
      const statusCode = Number(definition.status);
      if (seen.has(statusCode)) return [];
      seen.add(statusCode);
      return [{ ...definition, statusCode }];
    })
    .sort((left, right) => left.statusCode - right.statusCode);
}

function valueType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

type ExampleLeaf = { path: string; type: string };

function exampleLeaves(value: unknown, path = "", leaves: ExampleLeaf[] = []): ExampleLeaf[] {
  if (leaves.length >= 25) return leaves;
  if (value === null || typeof value !== "object") {
    leaves.push({ path, type: valueType(value) });
    return leaves;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) leaves.push({ path, type: "array" });
    else exampleLeaves(value[0], path ? `${path}.0` : "0", leaves);
    return leaves;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) leaves.push({ path, type: "object" });
  for (const [key, item] of entries) {
    exampleLeaves(item, path ? `${path}.${key}` : key, leaves);
    if (leaves.length >= 25) break;
  }
  return leaves;
}

function firstJsonExample(
  responses: Array<EndpointResponseDefinition & { statusCode: number }>
): unknown | undefined {
  for (const response of responses) {
    if (!response.example) continue;
    try {
      return JSON.parse(response.example) as unknown;
    } catch {
      // Continue to another documented response example.
    }
  }
  return undefined;
}

function hasRequiredInput(endpoint: EndpointConfig): boolean {
  const requiredPath = /\{[^}]+\}/.test(endpoint.url);
  const requiredQuery = (endpoint.queryParams ?? []).some((parameter) => parameter.required);
  return requiredPath || requiredQuery;
}

function documentedVariant(
  status: number,
  successStatus: number | undefined,
  hasAuthentication: boolean,
  requiredInput: boolean
): ApiTestCase["requestVariant"] | undefined {
  if (status === successStatus) return "default";
  if (hasAuthentication && (status === 401 || status === 403)) return "without-auth";
  if (requiredInput && (status === 400 || status === 404 || status === 422)) {
    return "missing-required";
  }
  return undefined;
}

export function generateRecommendedCases(
  endpoint: EndpointConfig,
  options: GenerateCasesOptions = {}
): GeneratedCasesResult {
  const cases: ApiTestCase[] = [];
  const skipped: GeneratedCaseSkip[] = [];
  const responses = concreteResponses(endpoint.responseDefinitions);
  const success = responses.find((response) => response.statusCode >= 200 && response.statusCode < 300);
  const responseTimeLimitMs = options.responseTimeLimitMs ?? DEFAULT_RESPONSE_TIME_MS;
  const requiredInput = hasRequiredInput(endpoint);
  const hasAuthentication = options.hasAuthentication ?? false;

  cases.push(generatedCase(endpoint, "happy-path", "Happy path", "default", (id) => [
    success
      ? assertion(id, "status", {
          kind: "status-equals",
          label: `Returns documented success status ${success.statusCode}`,
          expected: success.statusCode,
        })
      : assertion(id, "status", {
          kind: "status-in",
          label: "Returns a successful status",
          expected: ALL_SUCCESS_STATUSES,
        }),
  ]));

  cases.push(generatedCase(
    endpoint,
    "response-time",
    `Response time under ${responseTimeLimitMs} ms`,
    "default",
    (id) => [assertion(id, "response-time", {
      kind: "response-time-under",
      label: `Completes under ${responseTimeLimitMs} ms`,
      expected: responseTimeLimitMs,
    })]
  ));

  if (responses.length === 0) {
    skipped.push({
      kind: "documented-status",
      reason: "No concrete documented response statuses are available.",
    });
  } else {
    const usedVariants = new Set<ApiTestCase["requestVariant"]>();
    for (const response of responses) {
      const requestVariant = documentedVariant(
        response.statusCode,
        success?.statusCode,
        hasAuthentication,
        requiredInput
      );
      if (!requestVariant || usedVariants.has(requestVariant)) {
        skipped.push({
          kind: "documented-status",
          reason: `Documented status ${response.statusCode} cannot be safely induced by an available request variant.`,
        });
        continue;
      }
      usedVariants.add(requestVariant);
      cases.push(generatedCase(
        endpoint,
        `documented-status:${response.statusCode}`,
        `Documented ${response.statusCode} response`,
        requestVariant,
        (id) => [assertion(id, "status", {
          kind: "status-equals",
          label: `Returns ${response.statusCode}`,
          expected: response.statusCode,
        })]
      ));
    }
  }

  const example = firstJsonExample(responses);
  if (example === undefined) {
    skipped.push({
      kind: "body-example",
      reason: "No parseable JSON response example is available.",
    });
  } else {
    cases.push(generatedCase(endpoint, "body-example", "Response body example", "default", (id) =>
      exampleLeaves(example).flatMap((leaf, index) => [
        assertion(id, `path:${index}`, {
          kind: "body-path-exists",
          label: leaf.path ? `${leaf.path} exists` : "Response body exists",
          path: leaf.path,
        }),
        assertion(id, `type:${index}`, {
          kind: "body-path-type",
          label: leaf.path ? `${leaf.path} is ${leaf.type}` : `Response body is ${leaf.type}`,
          path: leaf.path,
          expected: leaf.type,
        }),
      ])
    ));
  }

  if (hasAuthentication) {
    cases.push(generatedCase(endpoint, "missing-auth", "Missing authentication", "without-auth", (id) => [
      assertion(id, "status", {
        kind: "status-in",
        label: "Rejects an unauthenticated request",
        expected: [401, 403],
      }),
    ]));
  } else {
    skipped.push({
      kind: "missing-auth",
      reason: "The endpoint is not marked as using authentication.",
    });
  }

  if (requiredInput) {
    cases.push(generatedCase(endpoint, "missing-required", "Missing required input", "missing-required", (id) => [
      assertion(id, "status", {
        kind: "status-in",
        label: "Rejects a request with required input omitted",
        expected: [400, 404, 422],
      }),
    ]));
  } else {
    skipped.push({
      kind: "missing-required",
      reason: "No required path or query input can be safely omitted; request-body requiredness is not imported.",
    });
  }

  return { cases, skipped };
}
