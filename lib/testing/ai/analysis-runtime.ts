import "server-only";

import { AiGatewayError } from "@/lib/ai/errors";
import type { AiModelGateway } from "@/lib/ai/gateway";
import { OpenRouterClient } from "@/lib/ai/openrouter/client";
import { readOpenRouterConfiguration } from "@/lib/ai/openrouter/config";
import type { VerifiedSession } from "@/lib/auth/guards";
import type { ApiTestRun } from "@/lib/testing/types";
import { readAiAnalysisConfig } from "./analysis-config";
import {
  analyzeCoverageGaps,
  explainTestRunFailure,
  type CoverageAnalysisSnapshot,
} from "./analysis-service";

export type AiAnalysisLoaders = Readonly<{
  loadRun(input: Readonly<{
    teamId: string;
    backendId: string;
    runId: string;
    signal: AbortSignal;
  }>): Promise<Readonly<{ teamId: string; run: ApiTestRun }> | null>;
  loadCoverageSnapshot(input: Readonly<{
    teamId: string;
    backendId: string;
    signal: AbortSignal;
  }>): Promise<CoverageAnalysisSnapshot | null>;
}>;

export type AiAnalysisRouteContext = Readonly<{
  session: VerifiedSession;
  signal: AbortSignal;
}>;

export function createAiAnalysisServices(dependencies: Readonly<{
  loaders: AiAnalysisLoaders;
  environment?: Record<string, string | undefined>;
  createGateway?: (config: ConstructorParameters<typeof OpenRouterClient>[0]) => AiModelGateway;
  now?: () => Date;
}>) {
  function runtime() {
    const environment = dependencies.environment ?? process.env;
    const openRouter = readOpenRouterConfiguration(environment);
    if (!openRouter.configured) {
      throw new AiGatewayError({ code: "configuration_error", message: "AI is not configured." });
    }
    return {
      gateway: dependencies.createGateway?.(openRouter.config) ?? new OpenRouterClient(openRouter.config),
      config: readAiAnalysisConfig(environment),
    };
  }

  return {
    explainFailure: async (value: unknown, context: AiAnalysisRouteContext) => {
      const configured = runtime();
      return explainTestRunFailure(value, configured.gateway, configured.config, {
        signal: context.signal,
        teamId: context.session.teamId,
        userId: context.session.userId,
        loadRun: dependencies.loaders.loadRun,
        now: dependencies.now,
      });
    },
    analyzeCoverage: async (value: unknown, context: AiAnalysisRouteContext) => {
      const configured = runtime();
      return analyzeCoverageGaps(value, configured.gateway, configured.config, {
        signal: context.signal,
        teamId: context.session.teamId,
        userId: context.session.userId,
        loadCoverageSnapshot: dependencies.loaders.loadCoverageSnapshot,
        now: dependencies.now,
      });
    },
  };
}
