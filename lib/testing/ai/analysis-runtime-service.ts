import "server-only";

import { AiGatewayError } from "@/lib/ai/errors";
import { OpenRouterClient } from "@/lib/ai/openrouter/client";
import { readOpenRouterConfiguration } from "@/lib/ai/openrouter/config";
import type { VerifiedSession } from "@/lib/auth/guards";
import { stableHash } from "@/lib/swagger/hash";
import { readAiAnalysisConfig } from "./analysis-config";
import {
  analyzeCoverageGaps,
  explainTestRunFailure,
} from "./analysis-service";
import type { CoverageAnalysisResult, FailureAnalysisResult } from "./analysis-types";
import { loadTeamCoverageSnapshot, loadTeamRun } from "./evidence-store";

/**
 * The wiring between an authenticated request and the analysis engine.
 *
 * `teamId` comes from the verified session and is passed to the loader; the
 * request body only names *which* run or backend to look at. The engine then
 * re-checks that what came back belongs to that team, so a loader bug fails
 * closed rather than leaking across tenants.
 *
 * The user identifier sent upstream is a salted hash. The provider gets a
 * stable key for abuse limits without receiving a real account id.
 */

function gateway() {
  const configuration = readOpenRouterConfiguration();
  if (!configuration.configured) {
    throw new AiGatewayError({
      code: "configuration_error",
      message: "AI is not configured.",
    });
  }
  return new OpenRouterClient(configuration.config);
}

function anonymousUserId(session: VerifiedSession): string {
  return `ai-user-${stableHash(`${session.teamId}:${session.userId}`)}`;
}

export async function runFailureAnalysis(
  request: unknown,
  context: { session: VerifiedSession; signal: AbortSignal }
): Promise<FailureAnalysisResult> {
  return explainTestRunFailure(request, gateway(), readAiAnalysisConfig(), {
    signal: context.signal,
    teamId: context.session.teamId,
    userId: anonymousUserId(context.session),
    loadRun: ({ teamId, backendId, runId }) =>
      loadTeamRun({ teamId, backendId, runId }),
  });
}

export async function runCoverageAnalysis(
  request: unknown,
  context: { session: VerifiedSession; signal: AbortSignal }
): Promise<CoverageAnalysisResult> {
  return analyzeCoverageGaps(request, gateway(), readAiAnalysisConfig(), {
    signal: context.signal,
    teamId: context.session.teamId,
    userId: anonymousUserId(context.session),
    loadCoverageSnapshot: ({ teamId, backendId }) =>
      loadTeamCoverageSnapshot({ teamId, backendId }),
  });
}
