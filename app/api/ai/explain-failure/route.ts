import { AiGatewayError } from "@/lib/ai/errors";
import {
  failureAnalysisRequestSchema,
  type FailureAnalysisRequest,
} from "@/lib/ai/schemas/analysis-request";
import type { FailureAnalysisResult } from "@/lib/testing/ai/analysis-types";
import {
  createAiAnalysisPostHandler,
  type AiAnalysisRouteService,
} from "../analysis-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type FailureAnalysisRouteService = AiAnalysisRouteService<
  FailureAnalysisRequest,
  FailureAnalysisResult
>;

export function createFailureAnalysisPostHandler(dependencies: Readonly<{
  service: FailureAnalysisRouteService;
  authenticate?: Parameters<typeof createAiAnalysisPostHandler>[0]["authenticate"];
}>) {
  return createAiAnalysisPostHandler({
    ...dependencies,
    schema: failureAnalysisRequestSchema,
    invalidRequestMessage: "Invalid failure analysis request",
    failureMessage: "AI failure analysis failed.",
  });
}

const unavailableService: FailureAnalysisRouteService = async () => {
  throw new AiGatewayError({
    code: "configuration_error",
    message: "The failure evidence loader is not connected.",
  });
};

export const POST = createFailureAnalysisPostHandler({ service: unavailableService });
