import { z } from "zod";

const shortText = z.string().trim().min(1).max(128);
const documentation = z.string().max(10_000);
const unknownArtifact = z.unknown();

const bodySchema = z.strictObject({
  contentType: z.string().trim().max(128),
  schema: unknownArtifact,
  example: unknownArtifact,
});

const operationSchema = z.strictObject({
  endpointId: shortText,
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]),
  path: z.string().trim().min(1).max(512).refine((value) => value.startsWith("/"), {
    message: "Endpoint path must be relative.",
  }),
  operationId: shortText.optional(),
  summary: z.string().max(1_000),
  description: documentation,
  tags: z.array(z.string().max(128)).max(50),
  parameters: z.array(z.strictObject({
    name: shortText,
    location: z.enum(["path", "query", "header", "cookie"]),
    required: z.boolean(),
    description: documentation,
    schema: unknownArtifact,
    example: unknownArtifact,
  })).max(100),
  authentication: z.array(z.strictObject({
    kind: z.enum(["bearer", "basic", "apiKey", "oauth2", "openId", "mutualTLS", "unknown"]),
    location: z.enum(["query", "header", "cookie"]).nullable(),
    name: z.string().trim().min(1).max(128).nullable(),
  })).max(20),
  requestBody: bodySchema.nullable(),
  responses: z.array(bodySchema.extend({
    status: z.string().trim().min(1).max(16),
    description: documentation,
  })).max(100),
});

const providerSchema = z.strictObject({
  allowFallbacks: z.boolean(),
  allowedProviders: z.array(shortText).max(20).optional(),
  deniedProviders: z.array(shortText).max(20).optional(),
  order: z.array(shortText).max(20).optional(),
  requireParameters: z.boolean().optional(),
  maxPromptUsdPerMillionTokens: z.number().finite().nonnegative().max(1_000),
  maxCompletionUsdPerMillionTokens: z.number().finite().nonnegative().max(1_000),
});

const goalsSchema = z.array(z.enum([
  "happy-path",
  "negative-inputs",
  "authentication",
  "boundaries",
  "schema-conformance",
  "failure-recovery",
  "performance",
])).min(1).max(7);

/**
 * What a browser may ask for. Model, budget, routing and privacy are server
 * policy (see lib/ai/draft-policy.ts) and are deliberately absent here.
 */
export const generateTestDraftClientRequestSchema = z.strictObject({
  operation: operationSchema,
  goals: goalsSchema,
});

export type GenerateTestDraftClientRequest = z.infer<
  typeof generateTestDraftClientRequestSchema
>;

export const generateTestDraftRequestSchema = z.strictObject({
  model: z.string().trim().min(1).max(256),
  fallbackModels: z.array(z.string().trim().min(1).max(256)).max(5),
  operation: operationSchema,
  goals: goalsSchema,
  limits: z.strictObject({
    maxCases: z.number().int().min(1).max(12),
    maxAssertionsPerCase: z.number().int().min(1).max(10),
    maxOutputTokens: z.number().int().min(256).max(12_000),
    maxTotalTokens: z.number().int().min(512).max(50_000),
    maxCostUsd: z.number().finite().positive().max(25),
    timeoutMs: z.number().int().min(1_000).max(120_000),
  }),
  provider: providerSchema,
  privacy: z.strictObject({
    dataCollection: z.literal("deny"),
    zeroDataRetention: z.boolean(),
    shareRequestBodies: z.boolean(),
    shareResponseBodies: z.boolean(),
  }),
}).superRefine((request, context) => {
  if (!request.provider.allowFallbacks && request.fallbackModels.length > 0) {
    context.addIssue({
      code: "custom",
      message: "Fallback models require provider fallbacks to be enabled.",
      path: ["fallbackModels"],
    });
  }
  if (request.limits.maxOutputTokens >= request.limits.maxTotalTokens) {
    context.addIssue({
      code: "custom",
      message: "Total token budget must include room for prompt tokens.",
      path: ["limits", "maxTotalTokens"],
    });
  }
  const modelIds = [request.model, ...request.fallbackModels];
  if (new Set(modelIds).size !== modelIds.length) {
    context.addIssue({
      code: "custom",
      message: "Requested model IDs must be unique.",
      path: ["fallbackModels"],
    });
  }
  const allowed = new Set(request.provider.allowedProviders ?? []);
  const overlap = (request.provider.deniedProviders ?? []).find((id) => allowed.has(id));
  if (overlap) {
    context.addIssue({
      code: "custom",
      message: "A provider cannot be both allowed and denied.",
      path: ["provider"],
    });
  }
});

export type GenerateTestDraftRequest = z.infer<typeof generateTestDraftRequestSchema>;

export const MAX_GENERATE_TEST_REQUEST_CHARS = 256_000;
