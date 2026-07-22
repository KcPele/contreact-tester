import "server-only";

import type { NormalizedAiModel } from "../types";
import { OpenRouterClient } from "./client";
import { readOpenRouterConfiguration } from "./config";

/** Cache-safe service entrypoint: reads secrets internally and returns only normalized models. */
export async function loadConfiguredOpenRouterModels(): Promise<NormalizedAiModel[]> {
  const configuration = readOpenRouterConfiguration();
  if (!configuration.configured) return [];
  return new OpenRouterClient(configuration.config).listModels();
}
