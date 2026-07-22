import { z } from "zod";

const boundedText = (max: number) => z.string().trim().min(1).max(max);
const expectedValueSchema = z.union([
  z.string().max(1_000),
  z.number().finite(),
  z.boolean(),
  z.null(),
  z.array(z.union([z.string().max(500), z.number().finite(), z.boolean(), z.null()])).max(20),
]);

export const aiProposedAssertionSchema = z.strictObject({
  kind: z.enum([
    "status-equals",
    "status-in",
    "response-time-under",
    "body-path-exists",
    "body-path-equals",
    "body-path-type",
  ]),
  label: boundedText(160),
  path: z.string().trim().max(256).nullable(),
  expected: expectedValueSchema,
});

export const aiProposedTestCaseSchema = z.strictObject({
  title: boundedText(120),
  purpose: boundedText(500),
  risk: z.enum(["low", "medium", "high"]),
  safety: z.enum(["read-only", "state-changing", "destructive", "load", "security"]),
  coverageLabels: z.array(boundedText(50)).max(12),
  requestVariant: z.enum(["default", "without-auth", "missing-required", "invalid-types"]),
  assertions: z.array(aiProposedAssertionSchema).min(1).max(10),
  preconditions: z.array(boundedText(300)).max(10),
  cleanupNeeds: z.array(boundedText(300)).max(10),
  rationale: boundedText(1_000),
  evidenceReferences: z.array(boundedText(300)).min(1).max(20),
  assumptions: z.array(boundedText(300)).max(10),
});

export const aiTestDraftOutputSchema = z.strictObject({
  cases: z.array(aiProposedTestCaseSchema).max(12),
  coverageNotes: z.array(boundedText(500)).max(20),
  warnings: z.array(boundedText(500)).max(20),
});

export type AiTestDraftOutput = z.infer<typeof aiTestDraftOutputSchema>;
export type AiProposedTestCase = z.infer<typeof aiProposedTestCaseSchema>;

export const AI_TEST_DRAFT_OUTPUT_JSON_SCHEMA = z.toJSONSchema(
  aiTestDraftOutputSchema,
  { target: "draft-2020-12" }
) as Record<string, unknown>;
