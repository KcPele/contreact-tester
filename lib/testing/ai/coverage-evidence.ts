import { z } from "zod";
import { AiGatewayError } from "@/lib/ai/errors";
import { analysisIdSchema } from "@/lib/ai/schemas/analysis-id";
import type { ApiTestSuite, ExecutableApiTestCase } from "@/lib/testing/types";
import { stableHash, stableJson } from "@/lib/swagger/hash";
import { sanitizeAgentEvidence } from "./agent-redaction";
import { deepFreeze } from "./immutable";

const MAX_OPERATIONS = 100;
const MAX_TESTS = 300;
const MAX_SUITES = 100;
const MAX_GAPS = 200;
const method = z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const operationSchema = z.strictObject({
  endpointId: analysisIdSchema,
  operationId: analysisIdSchema.nullable(),
  method,
  path: z.string().trim().min(1).max(512).refine((value) =>
    value.startsWith("/") && !value.startsWith("//") && !value.includes("?")
  ),
  summary: z.string().max(2_000),
  documentedStatuses: z.array(z.number().int().min(100).max(599)).max(100),
  requiredParameters: z.array(z.strictObject({
    name: analysisIdSchema,
    location: z.enum(["path", "query", "header", "cookie"]),
    typed: z.boolean(),
  })).max(100),
  authenticationRequired: z.boolean(),
});

export type ValueFreeOperationMetadata = z.infer<typeof operationSchema>;

export type CoverageGapKind =
  | "operation"
  | "documented-status"
  | "authentication"
  | "required-input"
  | "typed-input";

export type CoverageGapEvidence = {
  gapId: string;
  kind: CoverageGapKind;
  endpointId: string;
  operationCitationId: string;
  operationId: string | null;
  documentedStatus: number | null;
  relatedTestIds: string[];
  relatedSuiteIds: string[];
};

export type CoverageAnalysisEvidence = {
  backendId: string;
  operations: Array<{
    endpointId: string;
    citationId: string;
    operationId: string | null;
    method: string;
    path: string;
    summary: string;
    documentedStatuses: number[];
    requiredParameterCount: number;
    authenticationRequired: boolean;
    testIds: string[];
    suiteIds: string[];
  }>;
  tests: Array<{
    testId: string;
    endpointId: string;
    enabled: boolean;
    requestVariant: string;
    assertionKinds: string[];
  }>;
  suites: Array<{ suiteId: string; testIds: string[] }>;
  gaps: CoverageGapEvidence[];
  totalGapCount: number;
  gapsTruncated: boolean;
};

function statusAssertions(test: ExecutableApiTestCase): number[] {
  return test.assertions.flatMap((assertion) => {
    if (!assertion.enabled) return [];
    if ("config" in assertion && assertion.kind === "status-equals") {
      return [assertion.config.status];
    }
    if ("config" in assertion && assertion.kind === "status-in") {
      return assertion.config.statuses;
    }
    if ("config" in assertion) return [];
    if (assertion.kind === "status-equals" && Number.isInteger(assertion.expected)) {
      return [assertion.expected as number];
    }
    if (assertion.kind === "status-in" && Array.isArray(assertion.expected)) {
      return assertion.expected.filter((value): value is number => Number.isInteger(value));
    }
    return [];
  });
}

function gap(input: Omit<CoverageGapEvidence, "gapId">): CoverageGapEvidence {
  return { gapId: `coverage-gap-${stableHash(stableJson(input))}`, ...input };
}

function safeCoverageId(value: string): string {
  const parsed = analysisIdSchema.safeParse(value);
  if (!parsed.success) {
    throw new AiGatewayError({ code: "policy_blocked", message: "Coverage input has an unsafe identifier." });
  }
  return parsed.data;
}

function safeOperationPath(value: string): string {
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    // Keep malformed path text inert and pass it through the redactor.
  }
  return String(sanitizeAgentEvidence(decoded)).slice(0, 512);
}

export function buildCoverageEvidence(input: {
  backendId: string;
  operations: readonly ValueFreeOperationMetadata[];
  tests: readonly ExecutableApiTestCase[];
  suites: readonly ApiTestSuite[];
}): { evidence: CoverageAnalysisEvidence; inputHash: string; redactionPolicyVersion: string } {
  const parsedOperations = z.array(operationSchema).min(1).max(MAX_OPERATIONS).safeParse(input.operations);
  if (!parsedOperations.success || input.suites.some((suite) => suite.backendId !== input.backendId)) {
    throw new AiGatewayError({ code: "policy_blocked", message: "Coverage input violates backend scope." });
  }
  const operations = [...parsedOperations.data].sort((a, b) => a.endpointId.localeCompare(b.endpointId));
  if (new Set(operations.map((operation) => operation.endpointId)).size !== operations.length) {
    throw new AiGatewayError({ code: "policy_blocked", message: "Coverage operations must be unique." });
  }
  const citationIds = operations.map((operation) => operation.operationId ?? operation.endpointId);
  if (new Set(citationIds).size !== citationIds.length) {
    throw new AiGatewayError({ code: "policy_blocked", message: "Coverage citation IDs must be unique." });
  }
  const endpointIds = new Set(operations.map((operation) => operation.endpointId));
  if (input.tests.some((test) => !endpointIds.has(test.endpointId))) {
    throw new AiGatewayError({ code: "policy_blocked", message: "Coverage tests violate backend scope." });
  }
  if (input.tests.length > MAX_TESTS || input.suites.length > MAX_SUITES) {
    throw new AiGatewayError({ code: "policy_blocked", message: "Coverage definitions exceed analysis limits." });
  }
  const tests = [...input.tests].sort((a, b) => a.id.localeCompare(b.id));
  const testIds = new Set(tests.map((test) => test.id));
  const suites = [...input.suites].sort((a, b) => a.id.localeCompare(b.id)).map((suite) => ({
    suiteId: safeCoverageId(suite.id),
    testIds: suite.testCaseIds.filter((testId) => testIds.has(testId)).sort(),
  }));
  const safeTests = tests.map((test) => ({
    testId: safeCoverageId(test.id),
    endpointId: safeCoverageId(test.endpointId),
    enabled: test.enabled,
    requestVariant: test.requestVariant,
    assertionKinds: [...new Set(test.assertions.filter((item) => item.enabled).map((item) => item.kind))]
      .sort(),
  }));
  const gaps: CoverageGapEvidence[] = [];
  const safeOperations = operations.map((operation) => {
    const related = tests.filter((test) => test.endpointId === operation.endpointId && test.enabled);
    const relatedTestIds = related.map((test) => test.id);
    const relatedSuiteIds = suites.filter((suite) =>
      suite.testIds.some((testId) => relatedTestIds.includes(testId))
    ).map((suite) => suite.suiteId);
    const base = {
      endpointId: operation.endpointId,
      operationCitationId: operation.operationId ?? operation.endpointId,
      operationId: operation.operationId,
      relatedTestIds,
      relatedSuiteIds,
    };
    if (related.length === 0) gaps.push(gap({ ...base, kind: "operation", documentedStatus: null }));
    const statuses = new Set(related.flatMap(statusAssertions));
    for (const status of [...new Set(operation.documentedStatuses)].sort()) {
      if (!statuses.has(status)) {
        gaps.push(gap({ ...base, kind: "documented-status", documentedStatus: status }));
      }
    }
    if (operation.authenticationRequired && !related.some((test) => test.requestVariant === "without-auth")) {
      gaps.push(gap({ ...base, kind: "authentication", documentedStatus: null }));
    }
    if (operation.requiredParameters.length && !related.some((test) => test.requestVariant === "missing-required")) {
      gaps.push(gap({ ...base, kind: "required-input", documentedStatus: null }));
    }
    if (operation.requiredParameters.some((item) => item.typed) &&
      !related.some((test) => test.requestVariant === "invalid-types")) {
      gaps.push(gap({ ...base, kind: "typed-input", documentedStatus: null }));
    }
    return {
      endpointId: operation.endpointId,
      citationId: operation.operationId ?? operation.endpointId,
      operationId: operation.operationId,
      method: operation.method,
      path: safeOperationPath(operation.path),
      summary: String(sanitizeAgentEvidence(operation.summary)).slice(0, 1_000),
      documentedStatuses: [...new Set(operation.documentedStatuses)].sort(),
      requiredParameterCount: operation.requiredParameters.length,
      authenticationRequired: operation.authenticationRequired,
      testIds: relatedTestIds,
      suiteIds: relatedSuiteIds,
    };
  });
  const evidence: CoverageAnalysisEvidence = {
    backendId: safeCoverageId(input.backendId),
    operations: safeOperations,
    tests: safeTests,
    suites,
    gaps: gaps.sort((a, b) => a.gapId.localeCompare(b.gapId)).slice(0, MAX_GAPS),
    totalGapCount: gaps.length,
    gapsTruncated: gaps.length > MAX_GAPS,
  };
  const inputHash = stableHash(stableJson(evidence));
  return deepFreeze({ evidence, inputHash, redactionPolicyVersion: "coverage-evidence-v1" });
}
