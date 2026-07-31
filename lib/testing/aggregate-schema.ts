import { z } from "zod";
import { BASIS_POINTS_SCALE } from "./analytics-numbers";
import { SUPPORTED_PERCENTILES, type AggregateAssertion } from "./aggregate-assertions";

/**
 * Validation for run thresholds, shared by the store, the project manifest, and
 * the CLI. One schema means a threshold the app accepts is a threshold CI
 * accepts — a gate that disagrees with the dashboard is worse than no gate.
 */

const id = z.string().trim().min(1).max(160);
const label = z.string().trim().min(1).max(200);
const basisPoints = z.number().int().min(0).max(BASIS_POINTS_SCALE);
const milliseconds = z.number().int().positive().max(86_400_000);
const count = z.number().int().nonnegative().max(1_000_000);

const scope = z.strictObject({
  endpointIds: z.array(id).max(500).optional(),
});

function assertion<Kind extends AggregateAssertion["kind"]>(
  kind: Kind,
  config: z.ZodType
) {
  return z.strictObject({
    id,
    kind: z.literal(kind),
    label,
    enabled: z.boolean(),
    scope: scope.optional(),
    config,
  });
}

export const aggregateAssertionSchema = z.discriminatedUnion("kind", [
  assertion("pass-rate-at-least", z.strictObject({ basisPoints })),
  assertion("failure-count-at-most", z.strictObject({ count })),
  assertion("error-rate-below", z.strictObject({ basisPoints })),
  assertion(
    "latency-percentile-under",
    z.strictObject({
      percentile: z.union(
        SUPPORTED_PERCENTILES.map((value) => z.literal(value)) as [
          z.ZodLiteral<50>,
          z.ZodLiteral<75>,
          z.ZodLiteral<90>,
          z.ZodLiteral<95>,
          z.ZodLiteral<99>,
        ]
      ),
      maxMs: milliseconds,
    })
  ),
  assertion("latency-max-under", z.strictObject({ maxMs: milliseconds })),
  assertion("latency-mean-under", z.strictObject({ maxMs: milliseconds })),
  assertion(
    "throughput-at-least",
    z.strictObject({ requestsPerMinute: z.number().int().positive().max(1_000_000) })
  ),
  assertion("run-duration-under", z.strictObject({ maxMs: milliseconds })),
  assertion("undocumented-findings-at-most", z.strictObject({ count })),
]) as unknown as z.ZodType<AggregateAssertion>;

export const aggregateAssertionsSchema = z.array(aggregateAssertionSchema).max(200);

export type AggregateAssertionValidation =
  | { ok: true; assertion: AggregateAssertion }
  | { ok: false; errors: Array<{ path: string; message: string }> };

export function validateAggregateAssertion(value: unknown): AggregateAssertionValidation {
  const parsed = aggregateAssertionSchema.safeParse(value);
  if (parsed.success) return { ok: true, assertion: parsed.data };
  return {
    ok: false,
    errors: parsed.error.issues.map((issue) => ({
      path: issue.path.join(".") || "assertion",
      message: issue.message,
    })),
  };
}
