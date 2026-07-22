import { describe, expect, it } from "vitest";
import { checkAiBudget } from "./budgets";
import { AiGatewayError } from "./errors";

describe("checkAiBudget", () => {
  it("blocks projected work at every configured ceiling without mutating usage", () => {
    const consumed = {
      requests: 4,
      tokens: 8_000,
      costUsd: 0.75,
      elapsedMs: 20_000,
    };

    const decision = checkAiBudget(
      {
        maxRequests: 5,
        maxTokens: 10_000,
        maxCostUsd: 1,
        maxElapsedMs: 30_000,
      },
      consumed,
      { requests: 2, tokens: 2_500, costUsd: 0.3, elapsedMs: 11_000 }
    );

    expect(decision.allowed).toBe(false);
    expect(decision.exceeded).toEqual([
      "requests",
      "tokens",
      "cost_usd",
      "elapsed_ms",
    ]);
    expect(decision.projected).toEqual({
      requests: 6,
      tokens: 10_500,
      costUsd: 1.05,
      elapsedMs: 31_000,
    });
    expect(consumed.costUsd).toBe(0.75);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid usage value %s",
    (invalid) => {
      expect(() =>
        checkAiBudget(
          { maxCostUsd: 1 },
          { requests: 0, tokens: 0, costUsd: invalid, elapsedMs: 0 }
        )
      ).toThrow(AiGatewayError);
    }
  );
});
