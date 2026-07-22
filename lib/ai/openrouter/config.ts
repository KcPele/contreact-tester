import "server-only";

import { z } from "zod";
import { AiGatewayError } from "../errors";

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
const DEFAULT_TIMEOUT_MS = 30_000;

const openRouterEnvironmentSchema = z.object({
  OPENROUTER_API_KEY: z.string().trim().min(1),
  OPENROUTER_APP_NAME: z.string().trim().min(1).max(100).default("Contract Tester"),
  OPENROUTER_APP_URL: z.url(),
  OPENROUTER_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000)
    .default(DEFAULT_TIMEOUT_MS),
});

export type OpenRouterConfig = {
  apiKey: string;
  baseUrl: string;
  appName: string;
  appUrl: string;
  timeoutMs: number;
};

export type OpenRouterConfiguration =
  | { configured: false }
  | { configured: true; config: OpenRouterConfig };

export function readOpenRouterConfiguration(
  environment: Record<string, string | undefined> = process.env
): OpenRouterConfiguration {
  if (!environment.OPENROUTER_API_KEY?.trim()) return { configured: false };
  const parsed = openRouterEnvironmentSchema.safeParse(environment);
  if (!parsed.success) {
    throw new AiGatewayError({
      code: "configuration_error",
      message: "OpenRouter server configuration is invalid.",
    });
  }
  return {
    configured: true,
    config: {
      apiKey: parsed.data.OPENROUTER_API_KEY,
      baseUrl: DEFAULT_BASE_URL,
      appName: parsed.data.OPENROUTER_APP_NAME,
      appUrl: parsed.data.OPENROUTER_APP_URL,
      timeoutMs: parsed.data.OPENROUTER_TIMEOUT_MS,
    },
  };
}
