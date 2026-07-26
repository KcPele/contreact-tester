import { z } from "zod";
import type { ApiTestRun } from "@/lib/testing/types";

const assertionKindSchema = z.enum([
  "status-equals",
  "status-in",
  "response-time-under",
  "header-exists",
  "header-equals",
  "body-path-exists",
  "body-path-equals",
  "body-path-type",
  "body-schema",
]);

const headersSchema = z.record(z.string(), z.string());
const valueTruncationSchema = z.object({
  originalBytes: z.number().nonnegative(),
  storedBytes: z.number().nonnegative(),
});
const evidenceTruncationSchema = z.object({
  method: valueTruncationSchema.optional(),
  url: valueTruncationSchema.optional(),
  body: valueTruncationSchema.optional(),
  headers: z.object({
    originalCount: z.number().nonnegative(),
    storedCount: z.number().nonnegative(),
    omittedCount: z.number().nonnegative(),
    truncatedValueNames: z.array(z.string()),
  }).optional(),
});

const assertionResultSchema = z.object({
  assertionId: z.string(),
  label: z.string(),
  kind: assertionKindSchema,
  passed: z.boolean(),
  expected: z.unknown().optional(),
  actual: z.unknown().optional(),
  message: z.string(),
  truncation: z.object({
    label: valueTruncationSchema.optional(),
    expected: valueTruncationSchema.optional(),
    actual: valueTruncationSchema.optional(),
    message: valueTruncationSchema.optional(),
  }).optional(),
});

const requestSchema = z.object({
  method: z.string(),
  url: z.string(),
  headers: headersSchema,
  body: z.string().optional(),
  truncation: evidenceTruncationSchema.optional(),
});

const responseSchema = z.object({
  status: z.number(),
  headers: headersSchema,
  body: z.unknown(),
  bodyBytes: z.number().int().nonnegative().optional(),
  durationMs: z.number(),
  truncation: evidenceTruncationSchema.optional(),
});

const attemptSchema = z.object({
  attempt: z.number().int().positive(),
  outcome: z.enum(["response", "transport-error", "timeout", "canceled"]),
  startedAt: z.string(),
  completedAt: z.string(),
  durationMs: z.number().nonnegative(),
  statusCode: z.number().int().optional(),
  error: z.string().optional(),
  errorTruncation: valueTruncationSchema.optional(),
});

const extractionResultSchema = z.object({
  success: z.boolean(),
  extractionId: z.string(),
  variable: z.string(),
  source: z.string(),
  secret: z.boolean().optional(),
  value: z.unknown().optional(),
  valueTruncation: valueTruncationSchema.optional(),
  code: z.enum(["missing", "type", "invalid-path", "invalid-variable"]).optional(),
  message: z.string().optional(),
});

const testCaseResultSchema = z.object({
  id: z.string(),
  testCaseId: z.string(),
  endpointId: z.string(),
  testCaseName: z.string(),
  testCaseNameTruncation: valueTruncationSchema.optional(),
  status: z.enum(["passed", "failed", "error", "skipped"]),
  startedAt: z.string(),
  completedAt: z.string(),
  durationMs: z.number(),
  request: requestSchema.optional(),
  response: responseSchema.optional(),
  assertionResults: z.array(assertionResultSchema),
  attemptCount: z.number().int().nonnegative().optional(),
  attempts: z.array(attemptSchema).optional(),
  phase: z.enum(["setup", "test", "teardown"]).optional(),
  stepId: z.string().optional(),
  iterationId: z.string().optional(),
  dataRowId: z.string().optional(),
  extractionResults: z.array(extractionResultSchema).optional(),
  error: z.string().optional(),
  errorCode: z.enum([
    "transport",
    "timeout",
    "canceled",
    "configuration",
    "extraction",
  ]).optional(),
  errorTruncation: valueTruncationSchema.optional(),
});

const apiTestRunSchema = z.object({
  id: z.string(),
  suiteId: z.string().optional(),
  workflowId: z.string().optional(),
  environmentId: z.string().optional(),
  dataTableId: z.string().optional(),
  backendId: z.string(),
  name: z.string(),
  nameTruncation: valueTruncationSchema.optional(),
  trigger: z.enum(["manual", "scheduled", "ci"]),
  status: z.enum(["queued", "running", "passed", "failed", "canceled"]),
  startedAt: z.string(),
  completedAt: z.string().optional(),
  durationMs: z.number().optional(),
  total: z.number(),
  passed: z.number(),
  failed: z.number(),
  errors: z.number(),
  skipped: z.number(),
  results: z.array(testCaseResultSchema),
}) satisfies z.ZodType<ApiTestRun>;

const persistedRunsSchema = z.array(apiTestRunSchema);

/** Validates the untrusted local-storage boundary without defining new result types. */
export function parsePersistedTestRuns(value: unknown): ApiTestRun[] {
  const parsed = persistedRunsSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}
