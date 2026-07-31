import {
  coverageAnalysisRequestSchema,
  type CoverageAnalysisRequest,
} from "@/lib/ai/schemas/analysis-request";
import type { CoverageAnalysisResult } from "@/lib/testing/ai/analysis-types";
import { runCoverageAnalysis } from "@/lib/testing/ai/analysis-runtime-service";
import {
  createAiAnalysisPostHandler,
  type AiAnalysisRouteService,
} from "../analysis-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type CoverageAnalysisRouteService = AiAnalysisRouteService<
  CoverageAnalysisRequest,
  CoverageAnalysisResult
>;

export function createCoverageAnalysisPostHandler(dependencies: Readonly<{
  service: CoverageAnalysisRouteService;
  authenticate?: Parameters<typeof createAiAnalysisPostHandler>[0]["authenticate"];
}>) {
  return createAiAnalysisPostHandler({
    ...dependencies,
    schema: coverageAnalysisRequestSchema,
    invalidRequestMessage: "Invalid coverage analysis request",
    failureMessage: "AI coverage analysis failed.",
  });
}

export const POST = createCoverageAnalysisPostHandler({ service: runCoverageAnalysis });
