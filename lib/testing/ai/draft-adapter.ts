import { AiGatewayError } from "@/lib/ai/errors";
import {
  aiTestDraftOutputSchema,
  type AiProposedTestCase,
} from "@/lib/ai/schemas/test-drafts";
import { stableHash, stableJson } from "@/lib/swagger/hash";
import type { ApiAssertion, AssertionKind } from "@/lib/testing/types";
import {
  containsSecretLikeValue,
  type SanitizedAiOperation,
} from "@/lib/ai/redaction";
import type { AiGeneratedTestDraft } from "./types";

const PROHIBITED_SAFETY = new Set(["destructive", "load", "security"]);
const SENSITIVE_PATH = /(?:password|api[-_]?key|token|secret|session|credential)/i;
const UNSAFE_PATH = /(?:^|\.)(?:__proto__|prototype|constructor)(?:\.|$)/;

export type DraftConversionOptions = {
  endpointId: string;
  maxCases: number;
  maxAssertionsPerCase: number;
  promptVersion: string;
  promptName: string;
  generatorName: string;
  generatorVersion: string;
  timestamp: string;
  evidence: DraftEvidence;
};

export type DraftEvidence = {
  statusCodes: number[];
  bodyPathsByStatus: Record<string, string[]>;
  references: string[];
  hasAuthentication: boolean;
  hasRequiredInputs: boolean;
  hasTypedInputs: boolean;
};

function collectExamplePaths(value: unknown, path: string, paths: Set<string>, depth = 0) {
  if (depth > 6 || value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    if (value.length > 0) {
      const itemPath = `${path}[0]`;
      paths.add(itemPath);
      collectExamplePaths(value[0], itemPath, paths, depth + 1);
    }
    return;
  }
  for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, 60)) {
    const itemPath = path ? `${path}.${key}` : key;
    paths.add(itemPath);
    collectExamplePaths(item, itemPath, paths, depth + 1);
  }
}

function collectSchemaPaths(value: unknown, path: string, paths: Set<string>, depth = 0) {
  if (depth > 6 || value === null || typeof value !== "object" || Array.isArray(value)) return;
  const schema = value as Record<string, unknown>;
  if (schema.properties && typeof schema.properties === "object" && !Array.isArray(schema.properties)) {
    for (const [key, property] of Object.entries(schema.properties).slice(0, 60)) {
      const itemPath = path ? `${path}.${key}` : key;
      paths.add(itemPath);
      collectSchemaPaths(property, itemPath, paths, depth + 1);
    }
  }
  if (schema.items) {
    const itemPath = `${path}[0]`;
    paths.add(itemPath);
    collectSchemaPaths(schema.items, itemPath, paths, depth + 1);
  }
}

function hasTypedSchema(value: unknown): boolean {
  return Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    (typeof (value as Record<string, unknown>).type === "string" ||
      typeof (value as Record<string, unknown>).properties === "object")
  );
}

function hasRequiredSchemaFields(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const required = (value as Record<string, unknown>).required;
  return Array.isArray(required) && required.some((field) => typeof field === "string");
}

export function deriveDraftEvidence(operation: SanitizedAiOperation): DraftEvidence {
  const statusCodes = new Set<number>();
  const bodyPathsByStatus: Record<string, string[]> = {};
  for (const response of operation.responses) {
    if (!/^[1-5]\d{2}$/.test(response.status)) continue;
    const status = Number(response.status);
    statusCodes.add(status);
    const paths = new Set(bodyPathsByStatus[String(status)] ?? []);
    collectSchemaPaths(response.schema, "", paths);
    collectExamplePaths(response.example, "", paths);
    bodyPathsByStatus[String(status)] = [...paths].sort();
  }
  const references = new Set(["operation"]);
  for (const status of statusCodes) references.add(`response:${status}`);
  for (const [status, paths] of Object.entries(bodyPathsByStatus)) {
    for (const path of paths) references.add(`response:${status}:body-path:${path}`);
  }
  for (const parameter of operation.parameters) references.add(`parameter:${parameter.name}`);
  if (operation.authentication.present) references.add("authentication");
  if (operation.requestBody) references.add("request-body");
  return {
    statusCodes: [...statusCodes].sort(),
    bodyPathsByStatus,
    references: [...references].sort(),
    hasAuthentication: operation.authentication.present,
    hasRequiredInputs:
      operation.parameters.some((parameter) => parameter.required) ||
      hasRequiredSchemaFields(operation.requestBody?.schema),
    hasTypedInputs:
      operation.parameters.some((parameter) => hasTypedSchema(parameter.schema)) ||
      hasTypedSchema(operation.requestBody?.schema),
  };
}

function invalidDraft(): never {
  throw new AiGatewayError({
    code: "invalid_output",
    message: "The AI provider returned an invalid test draft.",
  });
}

function isInvalidDraft(error: unknown): error is AiGatewayError {
  return error instanceof AiGatewayError && error.code === "invalid_output";
}

function assertionExpected(
  kind: AssertionKind,
  expected: unknown,
  path: string | null,
  evidence: DraftEvidence,
  caseStatuses: number[]
) {
  if (kind === "status-equals") {
    if (path !== null) return invalidDraft();
    if (!Number.isInteger(expected) || Number(expected) < 100 || Number(expected) > 599) {
      return invalidDraft();
    }
    if (!evidence.statusCodes.includes(Number(expected))) return invalidDraft();
  } else if (kind === "status-in") {
    if (path !== null) return invalidDraft();
    if (
      !Array.isArray(expected) ||
      expected.length === 0 ||
      expected.some((status) => !Number.isInteger(status) || status < 100 || status > 599)
    ) return invalidDraft();
    if ((expected as number[]).some((status) => !evidence.statusCodes.includes(status))) {
      return invalidDraft();
    }
  } else if (kind === "response-time-under") {
    if (path !== null) return invalidDraft();
    if (!Number.isInteger(expected) || Number(expected) < 1 || Number(expected) > 120_000) {
      return invalidDraft();
    }
  } else if (kind === "body-path-type") {
    if (!["string", "integer", "number", "boolean", "object", "array", "null"].includes(String(expected))) {
      return invalidDraft();
    }
  } else if (kind === "body-path-exists" && expected !== null) {
    return invalidDraft();
  }

  const needsPath = kind.startsWith("body-path-");
  if (needsPath && !path) return invalidDraft();
  if (
    needsPath &&
    path &&
    (caseStatuses.length === 0 ||
      caseStatuses.some(
        (status) => !evidence.bodyPathsByStatus[String(status)]?.includes(path)
      ))
  ) return invalidDraft();
  if (path && UNSAFE_PATH.test(path)) return invalidDraft();
  if (kind === "body-path-equals" && path && SENSITIVE_PATH.test(path)) return invalidDraft();
  return expected;
}

function convertAssertion(
  proposed: AiProposedTestCase["assertions"][number],
  testCaseId: string,
  index: number,
  evidence: DraftEvidence,
  caseStatuses: number[]
): ApiAssertion {
  const expected = assertionExpected(
    proposed.kind,
    proposed.expected,
    proposed.path,
    evidence,
    caseStatuses
  );
  return {
    id: `ai-assertion-${stableHash(`${testCaseId}:${index}:${stableJson(proposed)}`)}`,
    kind: proposed.kind,
    label: proposed.label,
    enabled: true,
    ...(proposed.path ? { path: proposed.path } : {}),
    ...(expected === null && proposed.kind === "body-path-exists"
      ? {}
      : { expected }),
  };
}

function convertCase(
  proposed: AiProposedTestCase,
  options: DraftConversionOptions,
  index: number,
  warnings: Set<string>
): AiGeneratedTestDraft {
  if (
    proposed.evidenceReferences.some(
      (reference) => !options.evidence.references.includes(reference)
    )
  ) return invalidDraft();
  if (proposed.requestVariant === "without-auth" && !options.evidence.hasAuthentication) {
    return invalidDraft();
  }
  if (proposed.requestVariant === "missing-required" && !options.evidence.hasRequiredInputs) {
    return invalidDraft();
  }
  if (proposed.requestVariant === "invalid-types" && !options.evidence.hasTypedInputs) {
    return invalidDraft();
  }
  const stableSource = `${options.endpointId}:${options.promptVersion}:${index}:${stableJson(proposed)}`;
  const draftId = `ai-draft-${stableHash(stableSource)}`;
  const testCaseId = `ai-case-${stableHash(`${stableSource}:case`)}`;
  const retainedAssertions = proposed.assertions.slice(0, options.maxAssertionsPerCase);
  let caseStatuses: number[] | undefined;
  for (const assertion of retainedAssertions) {
    const constraint = assertion.kind === "status-equals" && typeof assertion.expected === "number"
      ? [assertion.expected]
      : assertion.kind === "status-in" && Array.isArray(assertion.expected)
        ? assertion.expected.filter((status): status is number => typeof status === "number")
        : undefined;
    if (!constraint) continue;
    caseStatuses = caseStatuses === undefined
      ? [...constraint]
      : caseStatuses.filter((status) => constraint.includes(status));
  }
  if (caseStatuses?.length === 0) return invalidDraft();
  const assertions = retainedAssertions
    .map((assertion, assertionIndex) =>
      convertAssertion(
        assertion,
        testCaseId,
        assertionIndex,
        options.evidence,
        caseStatuses ?? []
      )
    );
  if (proposed.assertions.length > assertions.length) {
    warnings.add(`Assertions for “${proposed.title}” were reduced to the assertion limit.`);
  }
  return {
    draftId,
    testCase: {
      id: testCaseId,
      endpointId: options.endpointId,
      name: proposed.title,
      description: proposed.purpose,
      enabled: false,
      requestVariant: proposed.requestVariant,
      assertions,
      source: "generated",
      createdAt: options.timestamp,
      updatedAt: options.timestamp,
    },
    purpose: proposed.purpose,
    risk: proposed.risk,
    safety: proposed.safety,
    coverageLabels: [...proposed.coverageLabels],
    preconditions: [...proposed.preconditions],
    cleanupNeeds: [...proposed.cleanupNeeds],
    rationale: proposed.rationale,
    evidenceReferences: [...proposed.evidenceReferences],
    assumptions: [...proposed.assumptions],
    generator: {
      name: options.generatorName,
      version: options.generatorVersion,
      promptName: options.promptName,
      promptVersion: options.promptVersion,
    },
  };
}

export function convertAiTestDrafts(
  value: unknown,
  options: DraftConversionOptions
): { drafts: AiGeneratedTestDraft[]; coverageNotes: string[]; warnings: string[] } {
  const parsed = aiTestDraftOutputSchema.safeParse(value);
  if (!parsed.success || containsSecretLikeValue(JSON.stringify(parsed.data))) {
    return invalidDraft();
  }
  const warnings = new Set(parsed.data.warnings);
  const supported = parsed.data.cases.filter((proposed) => {
    if (!PROHIBITED_SAFETY.has(proposed.safety)) return true;
    warnings.add(
      `A ${proposed.safety} proposal was omitted because that safety class is not supported.`
    );
    return false;
  });
  const limited = supported.slice(0, options.maxCases);
  if (supported.length > limited.length) {
    warnings.add(`Proposals were reduced to the configured case limit of ${options.maxCases}.`);
  }
  const drafts: AiGeneratedTestDraft[] = [];
  let invalidProposalCount = 0;
  for (const [index, proposed] of limited.entries()) {
    try {
      drafts.push(convertCase(proposed, options, index, warnings));
    } catch (error) {
      if (!isInvalidDraft(error)) throw error;
      invalidProposalCount += 1;
      warnings.add(
        `“${proposed.title}” was omitted because it was not supported by the endpoint documentation.`
      );
    }
  }
  if (drafts.length === 0 && invalidProposalCount > 0) return invalidDraft();
  return {
    drafts,
    coverageNotes: [...parsed.data.coverageNotes],
    warnings: [...warnings],
  };
}
