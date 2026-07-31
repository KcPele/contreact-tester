import "server-only";

import { z } from "zod";
import { AiGatewayError } from "@/lib/ai/errors";
import type { AiPrivacyPreferences, AiProviderPreferences } from "@/lib/ai/types";

const csv = z.string().transform((value) => value.split(",").map((item) => item.trim()).filter(Boolean));

/**
 * Kept in step with `lib/ai/draft-policy.ts`. Both must support strict
 * structured output, and the agent additionally needs tool calling.
 */
const DEFAULT_AGENT_MODEL = "openai/gpt-4o-mini";

/**
 * The agent model falls back to the general default.
 *
 * It used to be required, which meant explain-failure and coverage-gaps — which
 * use no tools at all — refused to run on a fresh install unless an *agent*
 * model was named. One `AI_DEFAULT_MODEL` now configures everything, and a team
 * that wants a distinct agent model can still set one.
 */
function defaultAgentModel(
  environment: Record<string, string | undefined>
): string | undefined {
  const configured =
    environment.OPENROUTER_AGENT_MODEL ??
    environment.AI_DEFAULT_MODEL ??
    environment.NEXT_PUBLIC_DEFAULT_AI_MODEL;
  const trimmed = configured?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

const environmentSchema = z.object({
  OPENROUTER_AGENT_MODEL: z.string().trim().min(1).max(256),
  OPENROUTER_AGENT_ALLOWED_MODELS: csv.optional(),
  OPENROUTER_AGENT_FALLBACK_MODELS: csv.default([]),
  OPENROUTER_AGENT_ALLOWED_PROVIDERS: csv.optional(),
  OPENROUTER_AGENT_DENIED_PROVIDERS: csv.optional(),
  OPENROUTER_AGENT_MAX_PROMPT_PRICE: z.coerce.number().finite().nonnegative().max(1_000).default(10),
  OPENROUTER_AGENT_MAX_COMPLETION_PRICE: z.coerce.number().finite().nonnegative().max(1_000).default(30),
  OPENROUTER_AGENT_REQUIRE_ZDR: z.enum(["true", "false"]).default("true"),
}).superRefine((value, context) => {
  const allowedModels = value.OPENROUTER_AGENT_ALLOWED_MODELS ?? [value.OPENROUTER_AGENT_MODEL];
  if (!allowedModels.includes(value.OPENROUTER_AGENT_MODEL)) {
    context.addIssue({ code: "custom", message: "Default agent model must be allowlisted." });
  }
  if (value.OPENROUTER_AGENT_FALLBACK_MODELS.some((model) => !allowedModels.includes(model))) {
    context.addIssue({ code: "custom", message: "Every fallback agent model must be allowlisted." });
  }
  const allowedProviders = new Set(value.OPENROUTER_AGENT_ALLOWED_PROVIDERS ?? []);
  if ((value.OPENROUTER_AGENT_DENIED_PROVIDERS ?? []).some((item) => allowedProviders.has(item))) {
    context.addIssue({ code: "custom", message: "Provider allow and deny lists cannot overlap." });
  }
});

export type SupervisedAgentServerConfig = {
  defaultModel: string;
  allowedModels: string[];
  fallbackModels: string[];
  provider: AiProviderPreferences;
  privacy: AiPrivacyPreferences;
};

export function readSupervisedAgentConfig(
  environment: Record<string, string | undefined> = process.env
): SupervisedAgentServerConfig {
  const parsed = environmentSchema.safeParse({
    ...environment,
    OPENROUTER_AGENT_MODEL: defaultAgentModel(environment) ?? DEFAULT_AGENT_MODEL,
  });
  if (!parsed.success) {
    throw new AiGatewayError({
      code: "configuration_error",
      message: "Supervised AI agent server configuration is invalid.",
    });
  }
  const value = parsed.data;
  const allowedModels = value.OPENROUTER_AGENT_ALLOWED_MODELS ?? [value.OPENROUTER_AGENT_MODEL];
  const fallbackModels = value.OPENROUTER_AGENT_FALLBACK_MODELS.filter((model) =>
    allowedModels.includes(model) && model !== value.OPENROUTER_AGENT_MODEL
  );
  return {
    defaultModel: value.OPENROUTER_AGENT_MODEL,
    allowedModels,
    fallbackModels,
    provider: {
      allowFallbacks: fallbackModels.length > 0,
      allowedProviders: value.OPENROUTER_AGENT_ALLOWED_PROVIDERS,
      deniedProviders: value.OPENROUTER_AGENT_DENIED_PROVIDERS,
      maxPromptUsdPerMillionTokens: value.OPENROUTER_AGENT_MAX_PROMPT_PRICE,
      maxCompletionUsdPerMillionTokens: value.OPENROUTER_AGENT_MAX_COMPLETION_PRICE,
    },
    privacy: {
      dataCollection: "deny",
      zeroDataRetention: value.OPENROUTER_AGENT_REQUIRE_ZDR === "true",
      shareRequestBodies: false,
      shareResponseBodies: false,
    },
  };
}

export function selectSupervisedAgentModel(
  requestedModel: string | undefined,
  config: SupervisedAgentServerConfig
): string {
  const selected = requestedModel ?? config.defaultModel;
  if (!config.allowedModels.includes(selected)) {
    throw new AiGatewayError({
      code: "policy_blocked",
      message: "Requested agent model is outside the server allowlist.",
    });
  }
  return selected;
}
