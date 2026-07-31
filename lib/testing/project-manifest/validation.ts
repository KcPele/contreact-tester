import { z } from "zod";
import { aggregateAssertionsSchema } from "../aggregate-schema";
import { normalizeAssertion } from "../assertion-normalization";
import { parseBodyPathSegments } from "../body-path";
import { normalizeRequestMutationPlan } from "../request-mutation-normalization";
import type { ApiTestCase, RequestMutationPlan } from "../types";
import { canonicalStringify, digestTestingProjectContent, manifestContent } from "./canonical";
import { pickOptionalContent, UNSAFE_JSON_KEYS } from "./internal";
import { portableSchemaIsCanonical } from "./schema";
import {
  contractTestCaseSchema,
  contractTestSuiteSchema,
} from "../contract-schema";
import {
  TESTING_PROJECT_SCHEMA_VERSION,
  type ManifestValidationError,
  type TestingProjectManifest,
  type ManifestValidationResult,
} from "./types";

const MAX_MANIFEST_BYTES = 5_242_880;
const MAX_DEPTH = 32;
const MAX_NODES = 100_000;
const id = z.string().min(1).max(160).refine((value) => !UNSAFE_JSON_KEYS.has(value), "ID is unsafe");
const timestamp = z.string().datetime();
const identifier = z.string().trim().min(1).max(80).regex(/^[A-Za-z_][\w.-]*$/)
  .refine((value) => !UNSAFE_JSON_KEYS.has(value), "Name is unsafe");
const schemaEvidence = z.union([z.record(z.string(), z.unknown()), z.boolean()]);

const parameterSchema = z.strictObject({
  name: z.string().min(1).max(256),
  location: z.enum(["path", "query", "header", "cookie"]),
  required: z.boolean(),
  schema: schemaEvidence.optional(),
});
const requestBodySchema = z.strictObject({
  required: z.boolean(),
  contentType: z.string().min(1).max(256).optional(),
  schema: schemaEvidence.optional(),
});
const responseSchema = z.strictObject({
  status: z.string().min(1).max(32),
  contentType: z.string().min(1).max(256).optional(),
  schema: schemaEvidence.optional(),
});
const endpointSchema = z.strictObject({
  id,
  backendId: id,
  name: z.string().min(1).max(200),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]),
  path: z.string().min(1).max(8_192).refine(
    (value) => value.startsWith("/") && !value.startsWith("//") &&
      !value.includes("://") && !/[?#]/.test(value),
    "Endpoint path must be a pathname without origin, query, or fragment"
  ),
  requestContentType: z.string().min(1).max(256).optional(),
  parameters: z.array(parameterSchema).max(1_000),
  requestBody: requestBodySchema.optional(),
  responses: z.array(responseSchema).max(1_000),
});
const testCaseSchema = z.strictObject({
  id,
  endpointId: id,
  name: z.string().min(1).max(500),
  description: z.string().max(5_000).optional(),
  enabled: z.boolean(),
  requestVariant: z.enum(["default", "without-auth", "missing-required", "invalid-types"]).default("default"),
  requestMutationPlan: z.unknown().optional(),
  assertions: z.array(z.unknown()).min(1).max(1_000),
  source: z.enum(["manual", "generated", "openapi"]),
  createdAt: timestamp,
  updatedAt: timestamp,
});
const suiteSchema = z.strictObject({
  id, backendId: id, name: z.string().min(1).max(200),
  description: z.string().max(5_000).optional(),
  testCaseIds: z.array(id).max(10_000), stopOnFailure: z.boolean(),
  createdAt: timestamp, updatedAt: timestamp,
});
const environmentVariableSchema = z.strictObject({
  id, name: identifier, value: z.string().max(20_000),
});
const secretReferenceSchema = z.strictObject({
  id, name: identifier,
});
const environmentSchema = z.strictObject({
  id, backendId: id, name: z.string().min(1).max(100),
  variables: z.array(environmentVariableSchema).max(100),
  secretReferences: z.array(secretReferenceSchema).max(100),
  createdAt: timestamp, updatedAt: timestamp,
}).superRefine((environment, context) => {
  const names = [...environment.variables, ...environment.secretReferences].map((item) => item.name);
  const ids = [...environment.variables, ...environment.secretReferences].map((item) => item.id);
  if (new Set(names).size !== names.length) context.addIssue({ code: "custom", path: ["variables"], message: "Variable names must be unique" });
  if (new Set(ids).size !== ids.length) context.addIssue({ code: "custom", path: ["variables"], message: "Variable IDs must be unique" });
});
const dataRowSchema = z.strictObject({
  id, enabled: z.boolean(), values: z.record(z.string(), z.string().max(20_000)),
});
const dataTableSchema = z.strictObject({
  id, backendId: id, name: z.string().min(1).max(100),
  columns: z.array(identifier).min(1).max(100),
  rows: z.array(dataRowSchema).max(10_000),
  createdAt: timestamp, updatedAt: timestamp,
}).superRefine((table, context) => {
  if (new Set(table.columns).size !== table.columns.length) context.addIssue({ code: "custom", path: ["columns"], message: "Column names must be unique" });
  if (new Set(table.rows.map((row) => row.id)).size !== table.rows.length) context.addIssue({ code: "custom", path: ["rows"], message: "Row IDs must be unique" });
  const columns = [...table.columns].sort().join("\0");
  table.rows.forEach((row, index) => {
    if (Object.keys(row.values).sort().join("\0") !== columns) context.addIssue({
      code: "custom", path: ["rows", index, "values"], message: "Row values must match table columns exactly",
    });
  });
});
const extractionSourceSchema = z.union([
  z.strictObject({ kind: z.literal("body"), path: z.string().min(1).max(500) }),
  z.strictObject({ kind: z.literal("header"), name: z.string().min(1).max(200) }),
]);
const extractionSchema = z.strictObject({
  id, variable: identifier.max(100), source: extractionSourceSchema,
  valueType: z.enum(["string", "number", "integer", "boolean", "object", "array", "null"]).optional(),
  secret: z.boolean().optional(),
}).superRefine((extraction, context) => {
  if (extraction.source.kind !== "body") return;
  const segments = parseBodyPathSegments(extraction.source.path);
  if (!segments || segments.some((segment) => UNSAFE_JSON_KEYS.has(segment))) {
    context.addIssue({ code: "custom", path: ["source", "path"], message: "Body path is invalid or unsafe" });
  }
});
const conditionSchema = z.strictObject({
  id, source: z.enum(["environment", "data", "runtime", "status"]),
  name: z.string().min(1).max(100).optional(),
  operator: z.enum(["exists", "not-exists", "equals", "not-equals"]),
  expected: z.union([z.string(), z.number().finite(), z.boolean(), z.null()]).optional(),
}).superRefine((condition, context) => {
  if (condition.source !== "status" && !condition.name) context.addIssue({ code: "custom", path: ["name"], message: "Variable name is required" });
  if (condition.source === "status" && condition.name !== undefined) context.addIssue({ code: "custom", path: ["name"], message: "Status predicates do not use a variable name" });
  if (["equals", "not-equals"].includes(condition.operator) && condition.expected === undefined) {
    context.addIssue({ code: "custom", path: ["expected"], message: "Comparison value is required" });
  }
  if (condition.source === "status" && condition.expected !== undefined &&
      (typeof condition.expected !== "number" || !Number.isInteger(condition.expected))) {
    context.addIssue({ code: "custom", path: ["expected"], message: "Earlier status must be an integer" });
  }
});
const contractExtractionSchema = z.strictObject({
  id,
  variable: z.string().trim().min(1).max(80),
  secret: z.boolean().optional(),
  source: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("contract-return"), path: z.string().trim().max(120).optional() }),
    z.strictObject({
      kind: z.literal("contract-event"),
      name: z.string().trim().min(1).max(120),
      arg: z.string().trim().min(1).max(120),
      occurrence: z.number().int().min(0).max(100).optional(),
    }),
    z.strictObject({
      kind: z.literal("contract-receipt"),
      field: z.enum(["status", "gasUsed", "confirmations"]),
    }),
  ]),
});
const workflowStepSchema = z.strictObject({
  id, testCaseId: id, phase: z.enum(["setup", "test", "teardown"]),
  enabled: z.boolean(), safeAfterCancellation: z.boolean(),
  extractions: z.array(extractionSchema).max(50), conditions: z.array(conditionSchema).max(20),
  // Hybrid steps. Absent `kind` means an ordinary HTTP step, so a workflow
  // written before hybrid steps existed validates unchanged.
  kind: z.enum(["http", "contract", "poll"]).optional(),
  contractId: id.optional(),
  contractExtractions: z.array(contractExtractionSchema).max(50).optional(),
  poll: z.strictObject({
    timeoutMs: z.number().int().min(100).max(600_000),
    intervalMs: z.number().int().min(50).max(60_000),
  }).optional(),
}).superRefine((step, context) => {
  if (step.kind === "contract" && !step.contractId) {
    context.addIssue({ code: "custom", path: ["contractId"], message: "A contract step must name its contract" });
  }
  if (step.kind === "poll" && !step.poll) {
    context.addIssue({ code: "custom", path: ["poll"], message: "A poll step must set a timeout and interval" });
  }
  if (step.safeAfterCancellation && step.phase !== "teardown") {
    context.addIssue({ code: "custom", path: ["safeAfterCancellation"], message: "Only teardown steps can be safe after cancellation" });
  }
  const names = step.extractions.map((item) => item.variable);
  if (new Set(names).size !== names.length) context.addIssue({ code: "custom", path: ["extractions"], message: "Extraction variable names must be unique" });
});
const workflowSchema = z.strictObject({
  id, backendId: id, name: z.string().min(1).max(100),
  description: z.string().max(500).optional(), enabled: z.boolean(), stopOnFailure: z.boolean(),
  environmentId: id.optional(), dataTableId: id.optional(),
  steps: z.array(workflowStepSchema).max(200), createdAt: timestamp, updatedAt: timestamp,
}).superRefine((workflow, context) => {
  if (new Set(workflow.steps.map((step) => step.id)).size !== workflow.steps.length) {
    context.addIssue({ code: "custom", path: ["steps"], message: "Workflow step IDs must be unique" });
  }
  const names = workflow.steps.flatMap((step) => step.extractions.map((item) => item.variable));
  if (new Set(names).size !== names.length) context.addIssue({ code: "custom", path: ["steps"], message: "Runtime extraction variables cannot collide across steps" });
});
const backendSchema = z.strictObject({
  id, name: z.string().min(1).max(200),
  baseUrlReference: z.string().min(1).max(200).regex(/^[A-Za-z_][\w.-]*$/),
});
const generatedBySchema = z.strictObject({
  name: z.string().min(1).max(100), version: z.string().min(1).max(100), generatedAt: timestamp,
});
const contractDefinitionSchema = z.strictObject({
  id,
  name: z.string().trim().min(1).max(200),
  address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  chainId: z.number().int().positive(),
  abi: z.unknown(),
  // Opaque key the runner maps to an environment variable; never a URL.
  rpcReference: z.string().min(1).max(200).regex(/^[A-Za-z_][\w.-]*$/),
});

const manifestSchema = z.strictObject({
  schemaVersion: z.literal(TESTING_PROJECT_SCHEMA_VERSION),
  generatedBy: generatedBySchema,
  backend: backendSchema,
  endpoints: z.array(endpointSchema).max(10_000),
  testCases: z.array(testCaseSchema).max(10_000),
  suites: z.array(suiteSchema).max(2_000),
  workflows: z.array(workflowSchema).max(2_000),
  environments: z.array(environmentSchema).max(2_000),
  dataTables: z.array(dataTableSchema).max(2_000),
  contracts: z.array(contractDefinitionSchema).max(2_000).optional(),
  contractTestCases: z.array(contractTestCaseSchema).max(10_000).optional(),
  contractSuites: z.array(contractTestSuiteSchema).max(2_000).optional(),
  quarantine: z.array(z.strictObject({
    testCaseId: id,
    reason: z.string().trim().min(1).max(500),
    quarantinedAt: timestamp,
    quarantinedBy: z.string().trim().max(200).optional(),
  })).max(2_000).optional(),
  aggregateAssertions: aggregateAssertionsSchema.optional(),
  contentDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
});

function inspectGraph(value: unknown): ManifestValidationError[] {
  const errors: ManifestValidationError[] = [];
  const stack: Array<{ value: unknown; path: string; depth: number }> = [{ value, path: "manifest", depth: 0 }];
  const visited = new WeakSet<object>();
  let nodes = 0;
  let primitiveBytes = 0;
  const addString = (text: string) => {
    for (let index = 0; index < text.length && primitiveBytes <= MAX_MANIFEST_BYTES; index += 1) {
      const code = text.charCodeAt(index);
      if (code === 34 || code === 92) primitiveBytes += 2;
      else if (code < 32) primitiveBytes += 6;
      else if (code < 128) primitiveBytes += 1;
      else if (code < 2_048) primitiveBytes += 2;
      else if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
        primitiveBytes += 4;
        index += 1;
      } else primitiveBytes += 3;
    }
  };
  try {
    while (stack.length > 0) {
      const item = stack.pop()!;
      if (typeof item.value === "string") {
        addString(item.value);
        if (primitiveBytes > MAX_MANIFEST_BYTES) return [{ path: item.path, message: "Manifest exceeds the byte limit" }];
        continue;
      }
      if (typeof item.value !== "object" || item.value === null) continue;
      if (item.depth > MAX_DEPTH) return [{ path: item.path, message: "Value exceeds the depth limit" }];
      nodes += 1;
      if (nodes > MAX_NODES) return [{ path: item.path, message: "Manifest exceeds the node limit" }];
      if (visited.has(item.value)) return [{ path: item.path, message: "Manifest contains a repeated or cyclic object" }];
      visited.add(item.value);
      const prototype = Object.getPrototypeOf(item.value);
      if (!Array.isArray(item.value) && prototype !== Object.prototype && prototype !== null) {
        return [{ path: item.path, message: "Manifest requires plain JSON objects" }];
      }
      for (const [key, child] of Object.entries(item.value)) {
        addString(key);
        if (primitiveBytes > MAX_MANIFEST_BYTES) return [{ path: item.path, message: "Manifest exceeds the byte limit" }];
        if (UNSAFE_JSON_KEYS.has(key)) errors.push({ path: `${item.path}.${key}`, message: "Unsafe object key" });
        stack.push({ value: child, path: `${item.path}.${key}`, depth: item.depth + 1 });
      }
    }
  } catch {
    return [{ path: "manifest", message: "Manifest could not be inspected safely" }];
  }
  return errors;
}

const sensitiveKey = /^(authorization|cookie|password|passwd|token|access[_-]?token|refresh[_-]?token|api[_-]?key|client[_-]?secret|private[_-]?key|credential)s?$/i;
const secretValue = /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\bBearer\s+\S+|\bBasic\s+[A-Za-z0-9+/=]+|\b(?:sk|ghp|github_pat|AKIA)[-_A-Za-z0-9]{12,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.)/;
const allowedSensitiveKeys = new Set(["secretReferences", "secret"]);

function secretErrors(value: unknown, path = "manifest"): ManifestValidationError[] {
  if (typeof value === "string") {
    return secretValue.test(value) ? [{ path, message: "Secret-looking value is not allowed" }] : [];
  }
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) => [
    ...(sensitiveKey.test(key) && !allowedSensitiveKeys.has(key)
      ? [{ path: `${path}.${key}`, message: "Secret-looking field is not allowed" }]
      : []),
    ...secretErrors(child, `${path}.${key}`),
  ]);
}

function extraKeys(value: unknown, allowed: readonly string[], path: string): ManifestValidationError[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
  const accepted = new Set(allowed);
  return Object.keys(value).filter((key) => !accepted.has(key)).map((key) => ({
    path: `${path}.${key}`, message: "Unknown field is not allowed",
  }));
}

function duplicateErrors<T extends { id: string }>(
  items: readonly T[], path: string
): ManifestValidationError[] {
  const seen = new Set<string>();
  return items.flatMap((item, index) => {
    if (seen.has(item.id)) return [{ path: `${path}.${index}.id`, message: `Duplicate ID ${item.id}` }];
    seen.add(item.id);
    return [];
  });
}

function normalizeCases(cases: z.infer<typeof testCaseSchema>[]): {
  cases: ApiTestCase[];
  errors: ManifestValidationError[];
} {
  const errors: ManifestValidationError[] = [];
  const normalized = cases.map((testCase, caseIndex) => {
    const assertions = testCase.assertions.flatMap((assertion, assertionIndex) => {
      const assertionRecord = typeof assertion === "object" && assertion !== null
        ? assertion as Record<string, unknown> : undefined;
      const allowed = assertionRecord && assertionRecord.config === undefined
        ? ["id", "kind", "label", "enabled", "path", "expected"]
        : ["id", "kind", "label", "enabled", "config"];
      const unknown = extraKeys(assertion, allowed, `testCases.${caseIndex}.assertions.${assertionIndex}`);
      if (unknown.length > 0) {
        errors.push(...unknown);
        return [];
      }
      const result = normalizeAssertion(assertion);
      if (result.ok) return [result.assertion];
      errors.push(...result.errors.map((error) => ({
        path: `testCases.${caseIndex}.assertions.${assertionIndex}.${error.path}`,
        message: error.message,
      })));
      return [];
    });
    if (new Set(assertions.map((item) => item.id)).size !== assertions.length) {
      errors.push({ path: `testCases.${caseIndex}.assertions`, message: "Assertion IDs must be unique" });
    }
    let requestMutationPlan: RequestMutationPlan | undefined;
    if (testCase.requestMutationPlan !== undefined) {
      const plan = normalizeRequestMutationPlan(testCase.requestMutationPlan);
      if (!plan.ok) errors.push({ path: `testCases.${caseIndex}.requestMutationPlan`, message: plan.reason });
      else requestMutationPlan = plan.plan;
    }
    const normalized = { ...testCase, assertions } as ApiTestCase;
    if (requestMutationPlan === undefined) {
      delete normalized.requestMutationPlan;
    } else {
      normalized.requestMutationPlan = requestMutationPlan;
    }
    return normalized;
  });
  return { cases: normalized, errors };
}

function referenceErrors(manifest: TestingProjectManifest): ManifestValidationError[] {
  const errors: ManifestValidationError[] = [];
  const backendId = manifest.backend.id;
  const endpoints = new Set(manifest.endpoints.map((item) => item.id));
  const cases = new Set(manifest.testCases.map((item) => item.id));
  const environments = new Set(manifest.environments.map((item) => item.id));
  const tables = new Set(manifest.dataTables.map((item) => item.id));
  const backendEntities = [...manifest.endpoints, ...manifest.suites, ...manifest.workflows,
    ...manifest.environments, ...manifest.dataTables];
  backendEntities.forEach((item) => {
    if (item.backendId !== backendId) errors.push({ path: `${item.id}.backendId`, message: "Cross-backend entity" });
  });
  manifest.endpoints.forEach((endpoint) => {
    const parameterKeys = endpoint.parameters.map((parameter) =>
      `${parameter.location}:${parameter.location === "header" ? parameter.name.toLowerCase() : parameter.name}`
    );
    if (new Set(parameterKeys).size !== parameterKeys.length) {
      errors.push({ path: `endpoints.${endpoint.id}.parameters`, message: "Duplicate parameter descriptor" });
    }
    const responseKeys = endpoint.responses.map((response) =>
      `${response.status}:${response.contentType?.toLowerCase() ?? ""}`
    );
    if (new Set(responseKeys).size !== responseKeys.length) {
      errors.push({ path: `endpoints.${endpoint.id}.responses`, message: "Duplicate response descriptor" });
    }
    const schemas: Array<[string, unknown]> = [
      ...endpoint.parameters.flatMap((parameter, index) => parameter.schema === undefined
        ? [] : [[`parameters.${index}.schema`, parameter.schema] as [string, unknown]]),
      ...(endpoint.requestBody?.schema === undefined ? [] : [["requestBody.schema", endpoint.requestBody.schema] as [string, unknown]]),
      ...endpoint.responses.flatMap((response, index) => response.schema === undefined
        ? [] : [[`responses.${index}.schema`, response.schema] as [string, unknown]]),
    ];
    schemas.forEach(([path, schema]) => {
      if (!portableSchemaIsCanonical(schema)) errors.push({
        path: `endpoints.${endpoint.id}.${path}`,
        message: "Schema contains unsupported, unsafe, or non-canonical evidence",
      });
    });
  });
  manifest.testCases.forEach((item) => {
    if (!endpoints.has(item.endpointId)) errors.push({ path: `testCases.${item.id}.endpointId`, message: "Dangling endpoint reference" });
  });
  const contractCases = new Set((manifest.contractTestCases ?? []).map((item) => item.id));
  const contractIds = new Set((manifest.contracts ?? []).map((item) => item.id));
  manifest.suites.forEach((suite) => {
    if (new Set(suite.testCaseIds).size !== suite.testCaseIds.length) {
      errors.push({ path: `suites.${suite.id}.testCaseIds`, message: "Duplicate test-case reference" });
    }
    suite.testCaseIds.forEach((caseId) => {
      if (!cases.has(caseId)) errors.push({ path: `suites.${suite.id}.testCaseIds`, message: `Dangling test-case reference ${caseId}` });
    });
  });
  manifest.workflows.forEach((workflow) => {
    if (workflow.environmentId && !environments.has(workflow.environmentId)) errors.push({ path: `workflows.${workflow.id}.environmentId`, message: "Dangling environment reference" });
    if (workflow.dataTableId && !tables.has(workflow.dataTableId)) errors.push({ path: `workflows.${workflow.id}.dataTableId`, message: "Dangling data-table reference" });
    workflow.steps.forEach((step) => {
      // A contract step resolves against the contract catalogue, not the HTTP one.
      const known = step.kind === "contract" ? contractCases : cases;
      if (!known.has(step.testCaseId)) {
        errors.push({
          path: `workflows.${workflow.id}.steps.${step.id}`,
          message: step.kind === "contract"
            ? "Dangling contract test-case reference"
            : "Dangling test-case reference",
        });
      }
      if (step.kind === "contract" && step.contractId && !contractIds.has(step.contractId)) {
        errors.push({
          path: `workflows.${workflow.id}.steps.${step.id}.contractId`,
          message: "Dangling contract reference",
        });
      }
    });
  });
  return errors;
}

function zodErrors(error: z.ZodError): ManifestValidationError[] {
  return error.issues.map((issue) => ({ path: issue.path.join(".") || "manifest", message: issue.message }));
}

/**
 * Everything except the content digest.
 *
 * Digesting needs Web Crypto and therefore an async call, which a synchronous
 * read path cannot make. Splitting the check keeps *shape* validation available
 * to callers that already know the digest was verified when the manifest was
 * written — reading back our own row, for instance — without letting them skip
 * the structural and secret-leak checks.
 */
export function validateTestingProjectManifestSync(
  value: unknown
): ManifestValidationResult {
  const prepared = prepareManifest(value);
  if (!prepared.ok) return prepared;
  return finishValidation(prepared.raw);
}

type PreparedManifest =
  | { ok: true; raw: Record<string, unknown> }
  | { ok: false; errors: ManifestValidationError[] };

function prepareManifest(value: unknown): PreparedManifest {
  let raw = value;
  try {
    if (typeof raw === "string") {
      if (new TextEncoder().encode(raw).length > MAX_MANIFEST_BYTES) {
        return { ok: false, errors: [{ path: "manifest", message: "Manifest exceeds the byte limit" }] };
      }
      raw = JSON.parse(raw);
    }
    const graphErrors = inspectGraph(raw);
    if (graphErrors.length > 0) return { ok: false, errors: graphErrors };
    if (new TextEncoder().encode(canonicalStringify(raw)).length > MAX_MANIFEST_BYTES) {
      return { ok: false, errors: [{ path: "manifest", message: "Manifest exceeds the byte limit" }] };
    }
  } catch {
    return { ok: false, errors: [{ path: "manifest", message: "Manifest must be valid bounded JSON" }] };
  }
  // `null` and arrays reach here as objects, so the shape is checked before a
  // property is read. Without this a stored `null` threw instead of failing.
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, errors: [{ path: "manifest", message: "Manifest must be a JSON object" }] };
  }
  const rawRecord = raw as Record<string, unknown>;
  if (typeof rawRecord.contentDigest !== "string") {
    return { ok: false, errors: [{ path: "contentDigest", message: "Content digest is required" }] };
  }
  return { ok: true, raw: rawRecord };
}

export async function validateTestingProjectManifest(value: unknown): Promise<ManifestValidationResult> {
  let raw = value;
  try {
    if (typeof raw === "string") {
      if (new TextEncoder().encode(raw).length > MAX_MANIFEST_BYTES) {
        return { ok: false, errors: [{ path: "manifest", message: "Manifest exceeds the byte limit" }] };
      }
      raw = JSON.parse(raw);
    }
    const graphErrors = inspectGraph(raw);
    if (graphErrors.length > 0) return { ok: false, errors: graphErrors };
    if (new TextEncoder().encode(canonicalStringify(raw)).length > MAX_MANIFEST_BYTES) {
      return { ok: false, errors: [{ path: "manifest", message: "Manifest exceeds the byte limit" }] };
    }
  } catch {
    return { ok: false, errors: [{ path: "manifest", message: "Manifest must be valid bounded JSON" }] };
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, errors: [{ path: "manifest", message: "Manifest must be a JSON object" }] };
  }
  const rawRecord = raw as Record<string, unknown>;
  if (typeof rawRecord.contentDigest !== "string") {
    return { ok: false, errors: [{ path: "contentDigest", message: "Content digest is required" }] };
  }
  const rawContent = {
    schemaVersion: rawRecord.schemaVersion,
    backend: rawRecord.backend,
    endpoints: rawRecord.endpoints,
    testCases: rawRecord.testCases,
    suites: rawRecord.suites,
    workflows: rawRecord.workflows,
    environments: rawRecord.environments,
    dataTables: rawRecord.dataTables,
    // Shares manifestContent's list, so the two can never drift into digesting
    // different sets of keys.
    ...pickOptionalContent(rawRecord),
  };
  const suppliedDigest = rawRecord.contentDigest;
  const rawDigest = await digestTestingProjectContent(rawContent);
  if (rawDigest !== suppliedDigest) {
    return { ok: false, errors: [{ path: "contentDigest", message: "Manifest content digest does not match" }] };
  }
  const finished = finishValidation(rawRecord);
  if (!finished.ok) return finished;
  const manifest = finished.manifest;
  manifest.contentDigest = await digestTestingProjectContent(manifestContent(manifest));
  return { ok: true, manifest: structuredClone(manifest) };
}

function finishValidation(raw: Record<string, unknown>): ManifestValidationResult {
  const parsed = manifestSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, errors: zodErrors(parsed.error) };
  const caseResult = normalizeCases(parsed.data.testCases);
  const environments = parsed.data.environments;
  const dataTables = parsed.data.dataTables;
  const workflows = parsed.data.workflows;
  if (caseResult.errors.length > 0) return { ok: false, errors: caseResult.errors };
  const manifest = { ...parsed.data, testCases: caseResult.cases, environments, dataTables, workflows } as TestingProjectManifest;
  const structuralErrors = [
    ...duplicateErrors(manifest.endpoints, "endpoints"),
    ...duplicateErrors(manifest.testCases, "testCases"),
    ...duplicateErrors(manifest.suites, "suites"),
    ...duplicateErrors(manifest.workflows, "workflows"),
    ...duplicateErrors(manifest.environments, "environments"),
    ...duplicateErrors(manifest.dataTables, "dataTables"),
    ...referenceErrors(manifest),
    ...manifest.environments.flatMap((environment, environmentIndex) =>
      environment.variables.flatMap((variable, variableIndex) => sensitiveKey.test(variable.name)
        ? [{
            path: `environments.${environmentIndex}.variables.${variableIndex}.name`,
            message: "Secret-looking variables must use secretReferences",
          }]
        : [])
    ),
    ...manifest.dataTables.flatMap((table, tableIndex) =>
      table.columns.flatMap((column, columnIndex) => sensitiveKey.test(column)
        ? [{
            path: `dataTables.${tableIndex}.columns.${columnIndex}`,
            message: "Secret-looking data columns are not allowed",
          }]
        : [])
    ),
    ...secretErrors(manifest),
  ];
  if (structuralErrors.length > 0) return { ok: false, errors: structuralErrors };
  return { ok: true, manifest: structuredClone(manifest) };
}
