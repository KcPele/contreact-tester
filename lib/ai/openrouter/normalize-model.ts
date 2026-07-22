import type { NormalizedAiModel } from "../types";
import type { OpenRouterModel } from "./schemas";

const TOKENS_PER_MILLION = 1_000_000;

function nonNegativeNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function perMillion(value: string | number | null | undefined): number | null {
  const perToken = nonNegativeNumber(value);
  return perToken === null ? null : perToken * TOKENS_PER_MILLION;
}

function modalitySides(modality: string | undefined): {
  input: string[];
  output: string[];
} {
  const [input = "", output = ""] = modality?.split("->") ?? [];
  return {
    input: input.split("+").filter(Boolean),
    output: output.split("+").filter(Boolean),
  };
}

function isoDate(value: string | number | undefined): string | undefined {
  if (value === undefined) return undefined;
  const date = new Date(typeof value === "number" ? value * 1_000 : value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function normalizeOpenRouterModel(
  model: OpenRouterModel,
  now = new Date()
): NormalizedAiModel {
  const fallbackModalities = modalitySides(model.architecture?.modality);
  const inputModalities = [
    ...new Set(model.architecture?.input_modalities ?? fallbackModalities.input),
  ];
  const outputModalities = [
    ...new Set(model.architecture?.output_modalities ?? fallbackModalities.output),
  ];
  const supportedParameters = [...new Set(model.supported_parameters)].sort();
  const deprecatedAt = isoDate(model.expiration_date ?? undefined);
  const deprecated = deprecatedAt !== undefined && Date.parse(deprecatedAt) <= now.getTime();

  return {
    id: model.id,
    authorId: model.id.split("/")[0] || "unknown",
    name: model.name,
    description: model.description ?? undefined,
    createdAt: isoDate(model.created),
    deprecatedAt,
    deprecated,
    contextLength:
      model.context_length ?? model.top_provider?.context_length ?? 0,
    maxOutputTokens: model.top_provider?.max_completion_tokens ?? undefined,
    inputModalities,
    outputModalities,
    supportedParameters,
    capabilities: {
      textOutput: outputModalities.includes("text"),
      jsonMode:
        supportedParameters.includes("response_format") ||
        supportedParameters.includes("structured_outputs"),
      structuredOutput: supportedParameters.includes("structured_outputs"),
      tools: supportedParameters.includes("tools"),
    },
    pricing: {
      promptUsdPerMillionTokens: perMillion(model.pricing.prompt),
      completionUsdPerMillionTokens: perMillion(model.pricing.completion),
      cacheReadUsdPerMillionTokens: perMillion(model.pricing.input_cache_read),
      cacheWriteUsdPerMillionTokens: perMillion(model.pricing.input_cache_write),
      requestUsd: nonNegativeNumber(model.pricing.request),
      imageUsd: nonNegativeNumber(model.pricing.image),
    },
  };
}
