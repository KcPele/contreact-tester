import { z } from "zod";

/**
 * Performance profiles.
 *
 * This is **not** a load generator, and the delivery plan is explicit that
 * building one before the functional runner was proven headless would be a
 * mistake. What it is: repeated execution of tests you already trust, under
 * modest concurrency, so latency is measured from a distribution rather than
 * from one lucky request.
 *
 * The limits below are deliberately small. A tool that lets you point ten
 * thousand virtual users at an API from a laptop is a tool that will eventually
 * be pointed at production by accident, and honest numbers from twenty
 * concurrent users beat dishonest ones from a thousand.
 */

export const PERFORMANCE_LIMITS = {
  maxConcurrency: 20,
  maxIterations: 500,
  maxDurationMs: 300_000,
  maxRampMs: 60_000,
} as const;

export const performanceProfileSchema = z
  .strictObject({
    id: z.string().trim().min(1).max(160),
    name: z.string().trim().min(1).max(200),
    /** Simultaneous virtual users. */
    concurrency: z.number().int().min(1).max(PERFORMANCE_LIMITS.maxConcurrency),
    /** Total passes over the selected cases, across all users. */
    iterations: z.number().int().min(1).max(PERFORMANCE_LIMITS.maxIterations),
    /**
     * Time to reach full concurrency. Starting every user at once measures a
     * thundering herd rather than steady-state behaviour.
     */
    rampMs: z.number().int().min(0).max(PERFORMANCE_LIMITS.maxRampMs).default(0),
    /** Hard stop regardless of remaining iterations. */
    maxDurationMs: z
      .number()
      .int()
      .min(1_000)
      .max(PERFORMANCE_LIMITS.maxDurationMs)
      .default(60_000),
    /** Pause between a user's iterations, so a profile can model think time. */
    thinkTimeMs: z.number().int().min(0).max(10_000).default(0),
  })
  .superRefine((profile, context) => {
    if (profile.iterations < profile.concurrency) {
      context.addIssue({
        code: "custom",
        path: ["iterations"],
        message: "Every virtual user needs at least one iteration.",
      });
    }
  });

export type PerformanceProfile = z.infer<typeof performanceProfileSchema>;

export const PROFILE_PRESETS: Array<Omit<PerformanceProfile, "id">> = [
  {
    name: "Smoke (1 user, 10 passes)",
    concurrency: 1,
    iterations: 10,
    rampMs: 0,
    maxDurationMs: 30_000,
    thinkTimeMs: 0,
  },
  {
    name: "Baseline (5 users, 50 passes)",
    concurrency: 5,
    iterations: 50,
    rampMs: 5_000,
    maxDurationMs: 60_000,
    thinkTimeMs: 100,
  },
  {
    name: "Sustained (10 users, 200 passes)",
    concurrency: 10,
    iterations: 200,
    rampMs: 10_000,
    maxDurationMs: 120_000,
    thinkTimeMs: 250,
  },
];

export type ProfileValidation =
  | { ok: true; profile: PerformanceProfile }
  | { ok: false; errors: Array<{ path: string; message: string }> };

export function validatePerformanceProfile(value: unknown): ProfileValidation {
  const parsed = performanceProfileSchema.safeParse(value);
  if (parsed.success) return { ok: true, profile: parsed.data };
  return {
    ok: false,
    errors: parsed.error.issues.map((issue) => ({
      path: issue.path.join(".") || "profile",
      message: issue.message,
    })),
  };
}

/** When each virtual user starts, spread evenly across the ramp. */
export function userStartOffsets(profile: PerformanceProfile): number[] {
  if (profile.concurrency === 1 || profile.rampMs === 0) {
    return Array.from({ length: profile.concurrency }, () => 0);
  }
  const step = profile.rampMs / (profile.concurrency - 1);
  return Array.from({ length: profile.concurrency }, (_, index) => Math.round(index * step));
}

/**
 * Iterations per user, distributed as evenly as the total allows.
 *
 * The remainder goes to the earliest users rather than being dropped, so the
 * requested total is always the total actually attempted.
 */
export function iterationsPerUser(profile: PerformanceProfile): number[] {
  const base = Math.floor(profile.iterations / profile.concurrency);
  const remainder = profile.iterations % profile.concurrency;
  return Array.from({ length: profile.concurrency }, (_, index) =>
    index < remainder ? base + 1 : base
  );
}
