import { z } from "zod";

export const MAX_SUPERVISED_AGENT_REQUEST_CHARS = 64_000;

export const supervisedAgentRequestSchema = z.strictObject({
  backendId: z.string().trim().min(1).max(128),
  objective: z.string().trim().min(1).max(4_000),
  model: z.string().trim().min(1).max(256).optional(),
  /**
   * Confirmations the user granted for a previously blocked state-changing
   * action. Only the id travels: who approved, when, and for how long are set
   * from the session and the server clock, never from the caller. A forged id
   * unlocks nothing, because the id is derived from the exact run arguments.
   */
  approvals: z.array(z.strictObject({
    confirmationId: z.string().trim().min(1).max(200),
  })).max(8).default([]),
  limits: z.strictObject({
    maxModelRequests: z.number().int().min(1).max(12),
    maxToolTurns: z.number().int().min(1).max(20),
    maxTestRequests: z.number().int().min(1).max(24),
    maxTokens: z.number().int().min(256).max(50_000),
    maxCostUsd: z.number().finite().positive().max(5),
    maxElapsedMs: z.number().int().min(1_000).max(120_000),
    maxOutputTokens: z.number().int().min(128).max(8_000),
  }),
}).superRefine((request, context) => {
  if (request.limits.maxOutputTokens >= request.limits.maxTokens) {
    context.addIssue({
      code: "custom",
      message: "The token budget must reserve capacity for model inputs.",
      path: ["limits", "maxTokens"],
    });
  }
});

export type SupervisedAgentRequest = z.infer<typeof supervisedAgentRequestSchema>;
