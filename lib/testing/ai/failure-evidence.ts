import { AiGatewayError } from "@/lib/ai/errors";
import { analysisIdSchema } from "@/lib/ai/schemas/analysis-id";
import type { ApiTestRun } from "@/lib/testing/types";
import { stableHash, stableJson } from "@/lib/swagger/hash";
import { sanitizeAgentEvidence } from "./agent-redaction";
import { deepFreeze } from "./immutable";

const MAX_CASES = 12;
const MAX_ASSERTIONS = 20;
const MAX_TEXT_CHARS = 512;
const MAX_VALUE_CHARS = 512;

export type FailureEvidenceCitation = {
  kind: "run" | "case-result" | "test" | "endpoint" | "assertion";
  id: string;
};

export type FailureAnalysisEvidence = {
  runId: string;
  backendId: string;
  completedAt: string;
  durationMs: number;
  counts: { total: number; passed: number; failed: number; errors: number; skipped: number };
  cases: Array<{
    caseResultId: string;
    testCaseId: string;
    endpointId: string;
    testCaseName: string;
    outcome: "failed" | "error";
    durationMs: number;
    request: { method: string; path: string } | null;
    response: { status: number; durationMs: number } | null;
    error: string | null;
    assertions: Array<{
      assertionId: string;
      label: string;
      kind: string;
      passed: boolean;
      expected: unknown;
      actual: unknown;
      message: string;
    }>;
  }>;
};

function relativePath(value: string): string {
  let path: string;
  try {
    const parsed = new URL(value, "https://contract-tester.invalid");
    path = parsed.pathname;
  } catch {
    const withoutQuery = value.split(/[?#]/, 1)[0];
    path = withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
  }
  try {
    path = decodeURIComponent(path);
  } catch {
    // Preserve malformed paths as inert text; sanitization still runs below.
  }
  return safeText(path).slice(0, 512);
}

function safeText(value: string | undefined): string {
  return String(sanitizeAgentEvidence(value ?? "")).slice(0, MAX_TEXT_CHARS);
}

function safeValue(value: unknown): unknown {
  const sanitized = sanitizeAgentEvidence(value);
  const serialized = stableJson(sanitized);
  return serialized.length <= MAX_VALUE_CHARS
    ? sanitized
    : `${serialized.slice(0, MAX_VALUE_CHARS)}…[TRUNCATED]`;
}

function safeId(value: string): string {
  const parsed = analysisIdSchema.safeParse(value);
  if (!parsed.success) {
    throw new AiGatewayError({
      code: "policy_blocked",
      message: "Failure evidence contains an unsafe identifier.",
    });
  }
  return parsed.data;
}

export function failureEvidenceCitations(evidence: FailureAnalysisEvidence) {
  const citations: FailureEvidenceCitation[] = [
    { kind: "run", id: evidence.runId },
    ...evidence.cases.flatMap((item): FailureEvidenceCitation[] => [
      { kind: "case-result", id: item.caseResultId },
      { kind: "test", id: item.testCaseId },
      { kind: "endpoint", id: item.endpointId },
      ...item.assertions.map((assertion): FailureEvidenceCitation => ({
        kind: "assertion", id: assertion.assertionId,
      })),
    ]),
  ];
  return citations;
}

export function buildFailureEvidence(run: ApiTestRun): {
  evidence: FailureAnalysisEvidence;
  inputHash: string;
  redactionPolicyVersion: string;
} {
  if (!run.completedAt || !["failed", "canceled"].includes(run.status)) {
    throw new AiGatewayError({
      code: "policy_blocked",
      message: "Only completed runs with deterministic failures can be explained.",
    });
  }
  const failedCases = run.results
    .filter((result) => result.status === "failed" || result.status === "error")
    .slice(0, MAX_CASES);
  if (failedCases.length === 0) {
    throw new AiGatewayError({ code: "policy_blocked", message: "Run has no failure evidence." });
  }
  let remainingAssertions = MAX_ASSERTIONS;
  const evidence: FailureAnalysisEvidence = {
    runId: safeId(run.id),
    backendId: safeId(run.backendId),
    completedAt: run.completedAt,
    durationMs: Math.max(0, Math.min(run.durationMs ?? 0, 86_400_000)),
    counts: {
      total: run.total, passed: run.passed, failed: run.failed,
      errors: run.errors, skipped: run.skipped,
    },
    cases: failedCases.map((result) => {
      const assertions = result.assertionResults.slice(0, remainingAssertions);
      remainingAssertions -= assertions.length;
      return {
        caseResultId: safeId(result.id),
        testCaseId: safeId(result.testCaseId),
        endpointId: safeId(result.endpointId),
        testCaseName: safeText(result.testCaseName),
        outcome: result.status as "failed" | "error",
        durationMs: Math.max(0, Math.min(result.durationMs, 86_400_000)),
        request: result.request ? {
          method: safeText(result.request.method).slice(0, 16).toUpperCase(),
          path: relativePath(result.request.url),
        } : null,
        response: result.response ? {
          status: result.response.status,
          durationMs: Math.max(0, Math.min(result.response.durationMs, 86_400_000)),
        } : null,
        error: result.error ? safeText(result.error) : null,
        assertions: assertions.map((assertion) => ({
          assertionId: safeId(assertion.assertionId),
          label: safeText(assertion.label),
          kind: assertion.kind.slice(0, 64),
          passed: assertion.passed,
          expected: safeValue(assertion.expected),
          actual: safeValue(assertion.actual),
          message: safeText(assertion.message),
        })),
      };
    }),
  };
  const inputHash = stableHash(stableJson(evidence));
  return deepFreeze({ evidence, inputHash, redactionPolicyVersion: "failure-evidence-v1" });
}
