import { z } from "zod";
import { AiGatewayError } from "../errors";
import { containsSecretLikeValue } from "../redaction";
import { analysisIdSchema } from "./analysis-id";

const text = z.string().trim().min(1).max(2_000);
const citationSchema = z.strictObject({
  kind: z.enum(["run", "case-result", "test", "endpoint", "assertion", "operation", "suite", "gap"]),
  id: analysisIdSchema,
});
const factSchema = z.strictObject({
  statement: text,
  citations: z.array(citationSchema).min(1).max(12),
});
const hypothesisSchema = z.strictObject({
  statement: text,
  confidence: z.enum(["low", "medium", "high"]),
  citations: z.array(citationSchema).min(1).max(12),
  uncertainties: z.array(text).max(8),
});
const proposalSchema = z.strictObject({
  kind: z.enum(["test-draft", "assertion-change", "suite-change", "implementation-check"]),
  title: text,
  rationale: text,
  reviewOnly: z.literal(true),
  targetEndpointId: analysisIdSchema.nullable(),
  targetTestIds: z.array(analysisIdSchema).max(12),
  targetSuiteIds: z.array(analysisIdSchema).max(12),
  citations: z.array(citationSchema).min(1).max(12),
});

export const failureAnalysisOutputSchema = z.strictObject({
  runId: analysisIdSchema,
  facts: z.array(factSchema).max(20),
  hypotheses: z.array(hypothesisSchema).max(12),
  proposals: z.array(proposalSchema).max(12),
  warnings: z.array(text).max(12),
}).superRefine((value, context) => {
  if (value.facts.length + value.hypotheses.length === 0) {
    context.addIssue({ code: "custom", message: "An explanation requires cited facts or hypotheses." });
  }
});

const coverageGapSchema = z.strictObject({
  gapId: analysisIdSchema,
  priority: z.enum(["low", "medium", "high"]),
  rationale: text,
  operationIds: z.array(analysisIdSchema).min(1).max(12),
  testIds: z.array(analysisIdSchema).max(12),
  suiteIds: z.array(analysisIdSchema).max(12),
});

export const coverageAnalysisOutputSchema = z.strictObject({
  backendId: analysisIdSchema,
  summary: text,
  facts: z.array(factSchema).max(20),
  hypotheses: z.array(hypothesisSchema).max(12),
  gaps: z.array(coverageGapSchema).min(1).max(50),
  proposals: z.array(proposalSchema).max(20),
  warnings: z.array(text).max(12),
});

export type FailureAnalysisOutput = z.infer<typeof failureAnalysisOutputSchema>;
export type CoverageAnalysisOutput = z.infer<typeof coverageAnalysisOutputSchema>;
export type AnalysisCitation = z.infer<typeof citationSchema>;

export const FAILURE_ANALYSIS_JSON_SCHEMA = z.toJSONSchema(
  failureAnalysisOutputSchema, { target: "draft-2020-12" }
) as Record<string, unknown>;
export const COVERAGE_ANALYSIS_JSON_SCHEMA = z.toJSONSchema(
  coverageAnalysisOutputSchema, { target: "draft-2020-12" }
) as Record<string, unknown>;

function invalidOutput(message: string): never {
  throw new AiGatewayError({ code: "invalid_output", message });
}

function rejectSecretOutput(value: unknown) {
  if (containsSecretLikeValue(JSON.stringify(value))) {
    invalidOutput("AI analysis output contained secret-like text.");
  }
}

function citationKey(value: AnalysisCitation): string {
  return `${value.kind}:${value.id}`;
}

function validateCitations(
  values: AnalysisCitation[],
  allowed: Set<string>
) {
  if (values.some((citation) => !allowed.has(citationKey(citation)))) {
    invalidOutput("AI analysis cited evidence outside the supplied snapshot.");
  }
}

function allCitations(output: {
  facts: Array<{ citations: AnalysisCitation[] }>;
  hypotheses: Array<{ citations: AnalysisCitation[] }>;
  proposals: Array<{ citations: AnalysisCitation[] }>;
}): AnalysisCitation[] {
  return [
    ...output.facts.flatMap((item) => item.citations),
    ...output.hypotheses.flatMap((item) => item.citations),
    ...output.proposals.flatMap((item) => item.citations),
  ];
}

export function parseFailureAnalysisOutput(
  value: unknown,
  scope: { runId: string; citations: AnalysisCitation[] }
): FailureAnalysisOutput {
  const parsed = failureAnalysisOutputSchema.safeParse(value);
  if (!parsed.success || parsed.data.runId !== scope.runId) {
    return invalidOutput("AI failure explanation violated its structured contract.");
  }
  rejectSecretOutput(parsed.data);
  const allowed = new Set(scope.citations.map(citationKey));
  validateCitations(allCitations(parsed.data), allowed);
  for (const proposal of parsed.data.proposals) {
    if (proposal.targetEndpointId && !allowed.has(`endpoint:${proposal.targetEndpointId}`)) {
      invalidOutput("AI failure proposal targeted an unknown endpoint.");
    }
    if (proposal.targetTestIds.some((id) => !allowed.has(`test:${id}`))) {
      invalidOutput("AI failure proposal targeted an unknown test.");
    }
    if (proposal.targetSuiteIds.length > 0) {
      invalidOutput("AI failure proposal targeted a suite outside the supplied evidence.");
    }
  }
  return parsed.data;
}

export function parseCoverageAnalysisOutput(
  value: unknown,
  scope: {
    backendId: string;
    gaps: Array<{
      gapId: string;
      operationCitationId: string;
      testIds: string[];
      suiteIds: string[];
    }>;
    operationIds: string[];
    endpointIds: string[];
    testIds: string[];
    suiteIds: string[];
  }
): CoverageAnalysisOutput {
  const parsed = coverageAnalysisOutputSchema.safeParse(value);
  if (!parsed.success || parsed.data.backendId !== scope.backendId) {
    return invalidOutput("AI coverage analysis violated its structured contract.");
  }
  rejectSecretOutput(parsed.data);
  const gapIds = scope.gaps.map((gap) => gap.gapId);
  const sets = {
    gap: new Set(gapIds), operation: new Set(scope.operationIds),
    endpoint: new Set(scope.endpointIds),
    test: new Set(scope.testIds), suite: new Set(scope.suiteIds),
  };
  const citations = allCitations(parsed.data);
  const allowedCitations = new Set([
    ...gapIds.map((id) => `gap:${id}`),
    ...scope.operationIds.map((id) => `operation:${id}`),
    ...scope.testIds.map((id) => `test:${id}`),
    ...scope.suiteIds.map((id) => `suite:${id}`),
  ]);
  validateCitations(citations, allowedCitations);
  for (const item of parsed.data.gaps) {
    const supplied = scope.gaps.find((gap) => gap.gapId === item.gapId);
    if (!sets.gap.has(item.gapId) || item.operationIds.some((id) => !sets.operation.has(id)) ||
      item.testIds.some((id) => !sets.test.has(id)) || item.suiteIds.some((id) => !sets.suite.has(id))) {
      invalidOutput("AI coverage analysis referenced an unknown artifact.");
    }
    const sameIds = (left: string[], right: string[]) =>
      [...left].sort().join("\u0000") === [...right].sort().join("\u0000");
    if (!supplied || !sameIds(item.operationIds, [supplied.operationCitationId]) ||
      !sameIds(item.testIds, supplied.testIds) || !sameIds(item.suiteIds, supplied.suiteIds)) {
      invalidOutput("AI coverage analysis changed a deterministic gap relationship.");
    }
  }
  for (const proposal of parsed.data.proposals) {
    if (proposal.targetEndpointId && !sets.endpoint.has(proposal.targetEndpointId)) {
      invalidOutput("AI coverage proposal targeted an unknown operation.");
    }
    if (proposal.targetTestIds.some((id) => !sets.test.has(id)) ||
      proposal.targetSuiteIds.some((id) => !sets.suite.has(id))) {
      invalidOutput("AI coverage proposal targeted an unknown definition.");
    }
  }
  return parsed.data;
}
