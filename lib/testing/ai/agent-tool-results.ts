import { z } from "zod";
import { aiProposedTestCaseSchema } from "@/lib/ai/schemas/test-drafts";
import type { SupervisedAgentToolName } from "@/lib/ai/schemas/supervised-agent-tools";

const id = z.string().trim().min(1).max(128);
const text = z.string().max(2_000);
const method = z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const relativePath = z.string().trim().min(1).max(512)
  .refine((value) => value.startsWith("/") && !value.startsWith("//") && !value.includes("?"), {
    message: "Evidence paths must be relative and query-free.",
  });
const runStatus = z.enum(["queued", "running", "passed", "failed", "canceled"]);
const caseStatus = z.enum(["passed", "failed", "error", "skipped"]);

const runSummarySchema = z.strictObject({
  runId: id,
  status: runStatus,
  total: z.number().int().nonnegative().max(10_000),
  passed: z.number().int().nonnegative().max(10_000),
  failed: z.number().int().nonnegative().max(10_000),
  errors: z.number().int().nonnegative().max(10_000),
  skipped: z.number().int().nonnegative().max(10_000),
  durationMs: z.number().int().nonnegative().max(86_400_000).nullable(),
  requestsMade: z.number().int().nonnegative().max(24),
}).superRefine((run, context) => {
  if (run.passed + run.failed + run.errors + run.skipped !== run.total) {
    context.addIssue({ code: "custom", message: "Run outcome counts must equal the total." });
  }
});

const evidenceValue = z.unknown();

export const supervisedAgentToolResultSchemas = {
  list_endpoints: z.array(z.strictObject({
    endpointId: id,
    method,
    path: relativePath,
    summary: text,
    destructive: z.boolean(),
  })).max(200),
  get_endpoint_contract: z.strictObject({
    endpointId: id,
    method,
    path: relativePath,
    summary: text,
    destructive: z.boolean(),
    parameters: z.array(z.strictObject({
      name: id,
      location: z.enum(["path", "query"]),
      required: z.boolean(),
    })).max(100),
    responseStatuses: z.array(z.string().max(16)).max(100),
    authenticationRequired: z.boolean(),
  }),
  list_tests: z.array(z.strictObject({
    testCaseId: id,
    endpointId: id,
    name: text,
    enabled: z.boolean(),
    source: z.enum(["manual", "generated", "openapi"]),
  })).max(200),
  list_suites: z.array(z.strictObject({
    suiteId: id,
    name: text,
    enabledTestCount: z.number().int().nonnegative().max(10_000),
  })).max(100),
  draft_test_cases: z.strictObject({
    draftOnly: z.literal(true),
    requiresReview: z.literal(true),
    endpointId: id,
    cases: z.array(aiProposedTestCaseSchema).min(1).max(6),
  }),
  run_test_cases: runSummarySchema,
  get_run_results: runSummarySchema.extend({
    cases: z.array(z.strictObject({
      caseResultId: id,
      testCaseId: id,
      endpointId: id,
      status: caseStatus,
      message: text,
      request: z.strictObject({
        method,
        path: relativePath,
        body: evidenceValue,
      }).nullable(),
      response: z.strictObject({
        status: z.number().int().min(100).max(599),
        body: evidenceValue,
        durationMs: z.number().int().nonnegative().max(86_400_000),
      }).nullable(),
      assertions: z.array(z.strictObject({
        label: text,
        passed: z.boolean(),
        expected: evidenceValue,
        actual: evidenceValue,
        message: text,
      })).max(20),
    })).max(20),
  }),
  explain_failures: z.strictObject({
    summary: text,
    likelyCauses: z.array(text).max(12),
    evidenceCaseResultIds: z.array(id).max(12),
    recommendations: z.array(text).max(12),
  }),
} as const satisfies Record<SupervisedAgentToolName, z.ZodType>;
