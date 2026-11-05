import { auditInsightsRequestSchema } from "@/lib/audit/ai/insights-schema";
import { runAuditInsights } from "@/lib/audit/ai/insights-service";
import { createAiAnalysisPostHandler } from "../analysis-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** AI executive summary, remediation plan and fix snippets for an audit report. */
export const POST = createAiAnalysisPostHandler({
  schema: auditInsightsRequestSchema,
  service: runAuditInsights,
  invalidRequestMessage: "Invalid audit insights request",
  failureMessage: "AI audit insights failed.",
});
