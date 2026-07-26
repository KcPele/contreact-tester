import "server-only";

import { z } from "zod";
import { AiGatewayError } from "@/lib/ai/errors";
import { readSupervisedAgentConfig } from "./agent-config";

const limitsSchema = z.object({
  OPENROUTER_ANALYSIS_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(128).max(8_000).default(2_000),
  OPENROUTER_ANALYSIS_MAX_TOTAL_TOKENS: z.coerce.number().int().min(512).max(50_000).default(12_000),
  OPENROUTER_ANALYSIS_MAX_COST_USD: z.coerce.number().finite().positive().max(5).default(1),
  OPENROUTER_ANALYSIS_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(30_000),
}).superRefine((value, context) => {
  if (value.OPENROUTER_ANALYSIS_MAX_OUTPUT_TOKENS >= value.OPENROUTER_ANALYSIS_MAX_TOTAL_TOKENS) {
    context.addIssue({ code: "custom", message: "Analysis total token budget must reserve prompt capacity." });
  }
});

export type AiAnalysisConfig = ReturnType<typeof readAiAnalysisConfig>;

export function readAiAnalysisConfig(
  environment: Record<string, string | undefined> = process.env
) {
  const base = readSupervisedAgentConfig(environment);
  const parsed = limitsSchema.safeParse(environment);
  if (!parsed.success) {
    throw new AiGatewayError({ code: "configuration_error", message: "AI analysis limits are invalid." });
  }
  return {
    ...base,
    limits: {
      maxOutputTokens: parsed.data.OPENROUTER_ANALYSIS_MAX_OUTPUT_TOKENS,
      maxTotalTokens: parsed.data.OPENROUTER_ANALYSIS_MAX_TOTAL_TOKENS,
      maxCostUsd: parsed.data.OPENROUTER_ANALYSIS_MAX_COST_USD,
      timeoutMs: parsed.data.OPENROUTER_ANALYSIS_TIMEOUT_MS,
    },
  };
}
