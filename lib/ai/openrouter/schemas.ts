import { z } from "zod";

const nullablePrice = z.union([z.string(), z.number()]).nullable().optional();

export const openRouterModelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().nullable().optional(),
  created: z.number().finite().optional(),
  expiration_date: z.string().nullable().optional(),
  context_length: z.number().int().nonnegative().optional(),
  architecture: z.object({
    modality: z.string().optional(),
    input_modalities: z.array(z.string()).optional(),
    output_modalities: z.array(z.string()).optional(),
  }).passthrough().optional(),
  top_provider: z.object({
    context_length: z.number().int().nonnegative().nullable().optional(),
    max_completion_tokens: z.number().int().nonnegative().nullable().optional(),
  }).passthrough().nullable().optional(),
  supported_parameters: z.array(z.string()).default([]),
  pricing: z.object({
    prompt: nullablePrice,
    completion: nullablePrice,
    request: nullablePrice,
    image: nullablePrice,
    input_cache_read: nullablePrice,
    input_cache_write: nullablePrice,
  }).passthrough(),
}).passthrough();

export type OpenRouterModel = z.infer<typeof openRouterModelSchema>;

export const openRouterModelsResponseSchema = z.object({
  data: z.array(openRouterModelSchema),
  links: z.object({ next: z.string().nullable().optional() }).passthrough().optional(),
  total_count: z.number().int().nonnegative().optional(),
}).passthrough();

export const openRouterErrorResponseSchema = z.object({
  error: z.object({
    code: z.union([z.number(), z.string()]).optional(),
    message: z.string().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  }).passthrough(),
}).passthrough();

export const openRouterEmbeddedErrorSchema = z.object({
  code: z.union([z.number(), z.string()]).optional(),
  message: z.string().optional(),
  metadata: z.object({
    error_type: z.string().optional(),
  }).passthrough().optional(),
}).passthrough();

const openRouterToolCallSchema = z.object({
  id: z.string().min(1).max(128),
  type: z.literal("function"),
  function: z.object({
    name: z.string().min(1).max(128),
    arguments: z.string().max(64_000),
  }).passthrough(),
}).passthrough();

export const openRouterChatResponseSchema = z.object({
  id: z.string(),
  model: z.string(),
  provider: z.string().optional(),
  choices: z.array(z.object({
    finish_reason: z.string().nullable(),
    error: openRouterEmbeddedErrorSchema.optional(),
    message: z.object({
      role: z.literal("assistant"),
      content: z.string().nullable(),
      tool_calls: z.array(openRouterToolCallSchema).max(128).optional(),
    }).passthrough(),
  }).passthrough()).min(1),
  usage: z.object({
    prompt_tokens: z.number().int().nonnegative(),
    completion_tokens: z.number().int().nonnegative(),
    total_tokens: z.number().int().nonnegative(),
    prompt_tokens_details: z.object({
      cached_tokens: z.number().int().nonnegative().optional(),
    }).passthrough().optional(),
    completion_tokens_details: z.object({
      reasoning_tokens: z.number().int().nonnegative().optional(),
    }).passthrough().optional(),
    cost: z.number().nonnegative().optional(),
    cost_details: z.object({
      upstream_inference_cost: z.number().nonnegative().optional(),
    }).passthrough().optional(),
  }).passthrough(),
}).passthrough();
