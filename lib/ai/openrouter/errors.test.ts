import { describe, expect, it } from "vitest";
import { AiGatewayError } from "../errors";
import { mapOpenRouterEmbeddedError, mapOpenRouterHttpError } from "./errors";

describe("mapOpenRouterHttpError", () => {
  it("maps authentication failures without leaking keys or raw metadata", () => {
    const apiKey = "sk-or-secret-value";
    const error = mapOpenRouterHttpError({
      status: 401,
      headers: new Headers({ "x-request-id": "request-1" }),
      body: {
        error: {
          code: 401,
          message: `Invalid Authorization: Bearer ${apiKey}`,
          metadata: { upstream: apiKey, prompt: "private prompt" },
        },
      },
    });

    expect(error).toBeInstanceOf(AiGatewayError);
    expect(error.code).toBe("configuration_error");
    expect(error.message).not.toContain(apiKey);
    expect(JSON.stringify(error.toSafeJSON())).not.toMatch(/secret-value|private prompt/);
    expect(error.toSafeJSON()).toMatchObject({
      code: "configuration_error",
      status: 401,
      requestId: "request-1",
      retryable: false,
    });
  });

  it("maps rate limits with a bounded retry delay", () => {
    const error = mapOpenRouterHttpError({
      status: 429,
      headers: new Headers({ "retry-after": "12" }),
      body: { error: { code: 429, message: "Slow down" } },
    });

    expect(error.toSafeJSON()).toMatchObject({
      code: "rate_limited",
      status: 429,
      retryAfterMs: 12_000,
      retryable: true,
    });
  });

  it.each([
    ["authentication", "configuration_error"],
    ["permission_denied", "policy_blocked"],
    ["payment_required", "budget_exceeded"],
    ["token_limit_exceeded", "budget_exceeded"],
  ] as const)("maps embedded %s errors to %s", (errorType, expectedCode) => {
    const error = mapOpenRouterEmbeddedError({
      message: "raw upstream details",
      metadata: { error_type: errorType },
    });

    expect(error.toSafeJSON()).toMatchObject({ code: expectedCode });
    expect(error.message).not.toContain("raw upstream details");
  });
});
