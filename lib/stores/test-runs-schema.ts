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

const assertionResultSchema = z.object({
  assertionId: z.string(),
  label: z.string(),
  kind: assertionKindSchema,
  passed: z.boolean(),
  expected: z.unknown().optional(),
  actual: z.unknown().optional(),
  message: z.string(),
});

const requestSchema = z.object({
  method: z.string(),
  url: z.string(),
  headers: headersSchema,
  body: z.string().optional(),
});

const responseSchema = z.object({
  status: z.number(),
  headers: headersSchema,
  body: z.unknown(),
  durationMs: z.number(),
});

const testCaseResultSchema = z.object({
  id: z.string(),
  testCaseId: z.string(),
  endpointId: z.string(),
  testCaseName: z.string(),
  status: z.enum(["passed", "failed", "error", "skipped"]),
  startedAt: z.string(),
  completedAt: z.string(),
  durationMs: z.number(),
  request: requestSchema.optional(),
  response: responseSchema.optional(),
  assertionResults: z.array(assertionResultSchema),
  error: z.string().optional(),
});

const apiTestRunSchema = z.object({
  id: z.string(),
  suiteId: z.string().optional(),
  backendId: z.string(),
  name: z.string(),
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
