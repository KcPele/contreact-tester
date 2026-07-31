import { describe, expect, it } from "vitest";
import { aiRequestErrorFrom } from "./client-error";
import { AiGatewayError } from "./errors";
import {
  AI_FAILURE_REASONS,
  AI_FAILURE_REASON_MESSAGES,
  defaultFailureReason,
  describeAiFailure,
  failureReasonForPolicy,
  isAiFailureReason,
} from "./failure-reasons";
import { mapOpenRouterHttpError } from "./openrouter/errors";

describe("the reason vocabulary", () => {
  it("has a message for every reason", () => {
    for (const reason of AI_FAILURE_REASONS) {
      expect(AI_FAILURE_REASON_MESSAGES[reason]).toBeTruthy();
    }
  });

  it("recognizes only its own vocabulary", () => {
    expect(isAiFailureReason("structured_output_required")).toBe(true);
    expect(isAiFailureReason("your model is bad")).toBe(false);
  });
});

describe("gateway errors carry a reason", () => {
  it("fills a default from the code when none is given", () => {
    expect(
      new AiGatewayError({ code: "timed_out", message: "x" }).reasons
    ).toEqual(["deadline_exceeded"]);
  });

  it("prefers an explicit reason over the default", () => {
    const error = new AiGatewayError({
      code: "model_unavailable",
      message: "x",
      reasons: ["structured_output_required"],
    });
    expect(error.reasons).toEqual(["structured_output_required"]);
    expect(error.toSafeJSON().reasons).toEqual(["structured_output_required"]);
  });

  it("leaves policy_blocked without a guess", () => {
    // It covers both our own contract validation and a provider privacy
    // rejection; picking one would be a confident wrong answer.
    expect(defaultFailureReason("policy_blocked")).toBeUndefined();
    expect(
      new AiGatewayError({ code: "policy_blocked", message: "x" }).reasons
    ).toEqual([]);
  });

  it("deduplicates repeated reasons", () => {
    const error = new AiGatewayError({
      code: "model_unavailable",
      message: "x",
      reasons: ["structured_output_required", "structured_output_required"],
    });
    expect(error.reasons).toEqual(["structured_output_required"]);
  });
});

describe("policy reasons map to caller actions", () => {
  it("translates a disqualifying model property", () => {
    expect(failureReasonForPolicy("structured_output_required")).toBe(
      "structured_output_required"
    );
    expect(failureReasonForPolicy("model_not_allowed")).toBe("model_not_listed");
    expect(failureReasonForPolicy("prompt_price_too_high")).toBe("price_too_high");
  });
});

describe("upstream statuses", () => {
  function mapped(status: number) {
    return mapOpenRouterHttpError({
      status,
      headers: new Headers(),
      body: { error: { message: "internal endpoint xyz is out of quota", code: status } },
    });
  }

  it("names the unambiguous ones", () => {
    expect(mapped(403).reasons).toEqual(["provider_privacy_policy"]);
    expect(mapped(402).reasons).toEqual(["provider_credit_exhausted"]);
    expect(mapped(404).reasons).toEqual(["model_not_listed"]);
  });

  it("never forwards the provider's own message", () => {
    for (const status of [402, 403, 404, 500]) {
      expect(mapped(status).message).not.toContain("xyz");
    }
  });
});

describe("the client error", () => {
  it("explains from reasons rather than the generic message", () => {
    const error = aiRequestErrorFrom(
      {
        error: "AI test draft generation failed.",
        code: "model_unavailable",
        reasons: ["structured_output_required"],
        detail: "ignored when reasons are present",
      },
      "fallback"
    );
    expect(error.code).toBe("model_unavailable");
    expect(error.explanation).toBe(
      AI_FAILURE_REASON_MESSAGES.structured_output_required
    );
  });

  it("falls back to the server's sentence, then to the caller's", () => {
    expect(
      aiRequestErrorFrom({ error: "failed", detail: "some detail" }, "fallback").explanation
    ).toBe("some detail");
    expect(aiRequestErrorFrom("not an object", "fallback").message).toBe("fallback");
    expect(aiRequestErrorFrom({ error: "failed" }, "fallback").explanation).toBeUndefined();
  });

  it("ignores a reason outside the vocabulary rather than rendering it", () => {
    const error = aiRequestErrorFrom(
      { error: "failed", reasons: ["totally-made-up"] },
      "fallback"
    );
    expect(error.reasons).toEqual([]);
  });
});

describe("describeAiFailure", () => {
  it("joins unique reasons and returns nothing for none", () => {
    expect(describeAiFailure([])).toBeUndefined();
    expect(
      describeAiFailure(["model_not_listed", "model_not_listed"])
    ).toBe(AI_FAILURE_REASON_MESSAGES.model_not_listed);
  });
});
