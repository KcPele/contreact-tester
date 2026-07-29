import "server-only";

import type {
  GenerateTestDraftClientRequest,
  GenerateTestDraftRequest,
} from "./schemas/generate-test-request";

/**
 * Server-owned generation policy. Callers choose *what* to draft (endpoint and
 * goals); the server decides the model, budget, routing and privacy posture so
 * a crafted request cannot widen spend or weaken the data-handling guarantees.
 */

const DEFAULT_MODEL = "openai/gpt-4o-mini";

export const AI_DRAFT_LIMITS: GenerateTestDraftRequest["limits"] = {
  maxCases: 10,
  maxAssertionsPerCase: 10,
  maxOutputTokens: 12_000,
  maxTotalTokens: 50_000,
  maxCostUsd: 1,
  timeoutMs: 60_000,
};

export const AI_DRAFT_PROVIDER: GenerateTestDraftRequest["provider"] = {
  allowFallbacks: false,
  maxPromptUsdPerMillionTokens: 10,
  maxCompletionUsdPerMillionTokens: 10,
};

export const AI_DRAFT_PRIVACY: GenerateTestDraftRequest["privacy"] = {
  dataCollection: "deny",
  zeroDataRetention: true,
  shareRequestBodies: false,
  shareResponseBodies: false,
};

export function readAiDraftModel(): string {
  const configured = process.env.AI_DEFAULT_MODEL
    ?? process.env.NEXT_PUBLIC_DEFAULT_AI_MODEL;
  const trimmed = configured?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : DEFAULT_MODEL;
}

export function buildAiDraftRequest(
  client: GenerateTestDraftClientRequest
): GenerateTestDraftRequest {
  return {
    model: readAiDraftModel(),
    fallbackModels: [],
    operation: client.operation,
    goals: client.goals,
    limits: AI_DRAFT_LIMITS,
    provider: AI_DRAFT_PROVIDER,
    privacy: AI_DRAFT_PRIVACY,
  };
}
