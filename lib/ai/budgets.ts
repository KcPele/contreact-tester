import { z } from "zod";
import { AiGatewayError } from "./errors";
import type {
  AiBudgetLimits,
  AiBudgetUsage,
} from "./types";

export type AiBudgetDimension =
  | "requests"
  | "tokens"
  | "cost_usd"
  | "elapsed_ms";

export type AiBudgetDecision = {
  allowed: boolean;
  exceeded: AiBudgetDimension[];
  projected: AiBudgetUsage;
};

const EMPTY_USAGE: AiBudgetUsage = {
  requests: 0,
  tokens: 0,
  costUsd: 0,
  elapsedMs: 0,
};

const wholeAmount = z.number().finite().int().nonnegative();
const decimalAmount = z.number().finite().nonnegative();
const budgetLimitsSchema = z.object({
  maxRequests: wholeAmount.optional(),
  maxTokens: wholeAmount.optional(),
  maxCostUsd: decimalAmount.optional(),
  maxElapsedMs: wholeAmount.optional(),
});
const budgetUsageSchema = z.object({
  requests: wholeAmount,
  tokens: wholeAmount,
  costUsd: decimalAmount,
  elapsedMs: wholeAmount,
});
const requestedUsageSchema = budgetUsageSchema.partial();
const budgetCheckSchema = z.object({
  limits: budgetLimitsSchema,
  consumed: budgetUsageSchema,
  requested: requestedUsageSchema,
});

export function checkAiBudget(
  limits: AiBudgetLimits,
  consumed: AiBudgetUsage,
  requested: Partial<AiBudgetUsage> = EMPTY_USAGE
): AiBudgetDecision {
  const validated = budgetCheckSchema.safeParse({ limits, consumed, requested });
  if (!validated.success) {
    throw new AiGatewayError({
      code: "policy_blocked",
      message: "AI budget values must be finite and non-negative.",
      cause: validated.error,
    });
  }
  const safeLimits = validated.data.limits;
  const safeConsumed = validated.data.consumed;
  const safeRequested = validated.data.requested;
  const projected = {
    requests: safeConsumed.requests + (safeRequested.requests ?? 0),
    tokens: safeConsumed.tokens + (safeRequested.tokens ?? 0),
    costUsd: safeConsumed.costUsd + (safeRequested.costUsd ?? 0),
    elapsedMs: safeConsumed.elapsedMs + (safeRequested.elapsedMs ?? 0),
  };
  const exceeded: AiBudgetDimension[] = [];

  if (safeLimits.maxRequests !== undefined && projected.requests > safeLimits.maxRequests) {
    exceeded.push("requests");
  }
  if (safeLimits.maxTokens !== undefined && projected.tokens > safeLimits.maxTokens) {
    exceeded.push("tokens");
  }
  if (safeLimits.maxCostUsd !== undefined && projected.costUsd > safeLimits.maxCostUsd) {
    exceeded.push("cost_usd");
  }
  if (safeLimits.maxElapsedMs !== undefined && projected.elapsedMs > safeLimits.maxElapsedMs) {
    exceeded.push("elapsed_ms");
  }

  return { allowed: exceeded.length === 0, exceeded, projected };
}
