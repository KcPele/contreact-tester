"use client";

import { useQuery } from "@tanstack/react-query";
import { z } from "zod";

const nullablePrice = z.number().nonnegative().nullable();
const modelSchema = z.object({
  id: z.string().min(1),
  authorId: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  createdAt: z.string().optional(),
  deprecatedAt: z.string().optional(),
  deprecated: z.boolean(),
  contextLength: z.number().int().nonnegative(),
  maxOutputTokens: z.number().int().nonnegative().optional(),
  inputModalities: z.array(z.string()),
  outputModalities: z.array(z.string()),
  supportedParameters: z.array(z.string()),
  capabilities: z.object({
    textOutput: z.boolean(),
    jsonMode: z.boolean(),
    structuredOutput: z.boolean(),
    tools: z.boolean(),
  }),
  pricing: z.object({
    promptUsdPerMillionTokens: nullablePrice,
    completionUsdPerMillionTokens: nullablePrice,
    cacheReadUsdPerMillionTokens: nullablePrice,
    cacheWriteUsdPerMillionTokens: nullablePrice,
    requestUsd: nullablePrice,
    imageUsd: nullablePrice,
  }),
});

const catalogueSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    configured: z.boolean(),
    models: z.array(modelSchema),
  }),
});

export type BrowserAiModel = z.infer<typeof modelSchema>;

async function fetchCatalogue() {
  const response = await fetch("/api/ai/models", { cache: "no-store" });
  const value: unknown = await response.json();
  if (!response.ok) {
    const error = z.object({ error: z.string() }).safeParse(value);
    throw new Error(error.success ? error.data.error : "AI model catalogue is unavailable.");
  }
  return catalogueSchema.parse(value).data;
}

export function useAiModelCatalogue() {
  return useQuery({
    queryKey: ["ai-model-catalogue"],
    queryFn: fetchCatalogue,
    retry: false,
    staleTime: 5 * 60_000,
  });
}
