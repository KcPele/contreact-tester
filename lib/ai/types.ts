export type AiModelCapability =
  | "text-output"
  | "json-mode"
  | "structured-output"
  | "tools";

export type AiModelPricing = {
  promptUsdPerMillionTokens: number | null;
  completionUsdPerMillionTokens: number | null;
  cacheReadUsdPerMillionTokens: number | null;
  cacheWriteUsdPerMillionTokens: number | null;
  requestUsd: number | null;
  imageUsd: number | null;
};

export type AiModelCapabilities = {
  textOutput: boolean;
  jsonMode: boolean;
  structuredOutput: boolean;
  tools: boolean;
};

export type NormalizedAiModel = {
  id: string;
  /** Model author namespace from the OpenRouter model ID, not a serving provider. */
  authorId: string;
  name: string;
  description?: string;
  createdAt?: string;
  deprecatedAt?: string;
  deprecated: boolean;
  contextLength: number;
  maxOutputTokens?: number;
  inputModalities: string[];
  outputModalities: string[];
  supportedParameters: string[];
  capabilities: AiModelCapabilities;
  pricing: AiModelPricing;
};

export type AiProviderPreferences = {
  allowFallbacks: boolean;
  allowedProviders?: string[];
  deniedProviders?: string[];
  order?: string[];
  requireParameters?: boolean;
  maxPromptUsdPerMillionTokens?: number;
  maxCompletionUsdPerMillionTokens?: number;
};

export type AiPrivacyPreferences = {
  dataCollection: "deny";
  zeroDataRetention?: boolean;
  shareRequestBodies?: boolean;
  shareResponseBodies?: boolean;
};

export type AiJsonSchema = Record<string, unknown>;

export type AiToolCall = {
  id: string;
  name: string;
  arguments: unknown;
};

export type AiMessage =
  | { role: "system" | "user"; content: string; name?: string }
  | { role: "assistant"; content?: string; toolCalls?: AiToolCall[]; name?: string }
  | { role: "tool"; content: string; toolCallId: string; name?: string };

export type AiToolDefinition = {
  name: string;
  description?: string;
  parameters: AiJsonSchema;
};

export type AiToolChoice =
  | "none"
  | "auto"
  | { name: string };

export type AiStructuredOutput<T> = {
  name: string;
  schema: AiJsonSchema;
  parse: (value: unknown) => T;
};

export type AiCompletionInput<T> = {
  model: string;
  fallbackModels?: string[];
  messages: AiMessage[];
  output: AiStructuredOutput<T>;
  tools?: AiToolDefinition[];
  toolChoice?: AiToolChoice;
  provider: AiProviderPreferences;
  privacy: AiPrivacyPreferences;
  temperature?: number;
  maxOutputTokens: number;
  userId?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
};

export type AiUsage = {
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  cachedTokens: number;
  totalTokens: number;
};

export type AiCost = {
  reportedUsd?: number;
  upstreamInferenceUsd?: number;
};

export type AiCompletionResult<T> = {
  id: string;
  requestedModel: string;
  resolvedModel: string;
  provider?: string;
  output?: T;
  content?: string;
  toolCalls: AiToolCall[];
  finishReason: string;
  usage: AiUsage;
  cost: AiCost;
  durationMs: number;
};

export type AiBudgetLimits = {
  maxRequests?: number;
  maxTokens?: number;
  maxCostUsd?: number;
  maxElapsedMs?: number;
};

export type AiBudgetUsage = {
  requests: number;
  tokens: number;
  costUsd: number;
  elapsedMs: number;
};

export type AiBudgetScope = "run" | "day" | "month" | "project" | "user";

export type AiScopedBudget = {
  scope: AiBudgetScope;
  limits: AiBudgetLimits;
};
