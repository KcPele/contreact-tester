import { z } from "zod";
import { analysisIdSchema } from "./analysis-id";

export const failureAnalysisRequestSchema = z.strictObject({
  backendId: analysisIdSchema,
  runId: analysisIdSchema,
  completedAt: z.iso.datetime({ offset: true }),
});

export const coverageAnalysisRequestSchema = z.strictObject({
  backendId: analysisIdSchema,
  snapshotHash: z.string().regex(/^[a-f0-9]{8,128}$/i),
});

export type FailureAnalysisRequest = z.infer<typeof failureAnalysisRequestSchema>;
export type CoverageAnalysisRequest = z.infer<typeof coverageAnalysisRequestSchema>;
export const MAX_ANALYSIS_REQUEST_CHARS = 16_000;
