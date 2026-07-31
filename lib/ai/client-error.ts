import { z } from "zod";
import {
  AI_FAILURE_REASONS,
  AI_FAILURE_REASON_MESSAGES,
  type AiFailureReason,
} from "./failure-reasons";

/**
 * The client half of an AI failure.
 *
 * A category alone ("model_unavailable") sends whoever is holding the mouse to
 * read server logs. The reason is what tells them which knob to turn, so it is
 * carried on the error object and rendered rather than collapsed into a
 * sentence at the fetch boundary.
 */

const errorBodySchema = z.object({
  error: z.string().optional(),
  code: z.string().optional(),
  detail: z.string().optional(),
  reasons: z.array(z.enum(AI_FAILURE_REASONS)).optional(),
  retryAfterMs: z.number().optional(),
});

export class AiRequestError extends Error {
  readonly code?: string;
  readonly reasons: readonly AiFailureReason[];
  readonly detail?: string;
  readonly retryAfterMs?: number;

  constructor(input: {
    message: string;
    code?: string;
    reasons?: readonly AiFailureReason[];
    detail?: string;
    retryAfterMs?: number;
  }) {
    super(input.message);
    this.name = "AiRequestError";
    this.code = input.code;
    this.reasons = input.reasons ?? [];
    this.detail = input.detail;
    this.retryAfterMs = input.retryAfterMs;
  }

  /** Reason sentences, falling back to whatever the server explained. */
  get explanation(): string | undefined {
    if (this.reasons.length > 0) {
      return this.reasons.map((reason) => AI_FAILURE_REASON_MESSAGES[reason]).join(" ");
    }
    return this.detail;
  }
}

export function aiRequestErrorFrom(value: unknown, fallback: string): AiRequestError {
  const parsed = errorBodySchema.safeParse(value);
  if (!parsed.success) return new AiRequestError({ message: fallback });
  return new AiRequestError({
    message: parsed.data.error ?? fallback,
    ...(parsed.data.code ? { code: parsed.data.code } : {}),
    ...(parsed.data.reasons ? { reasons: parsed.data.reasons } : {}),
    ...(parsed.data.detail ? { detail: parsed.data.detail } : {}),
    ...(parsed.data.retryAfterMs !== undefined
      ? { retryAfterMs: parsed.data.retryAfterMs }
      : {}),
  });
}
