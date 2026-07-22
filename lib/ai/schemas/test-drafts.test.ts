import { describe, expect, it } from "vitest";
import { buildOpenRouterChatRequest } from "@/lib/ai/openrouter/completion";
import { generateTestDraftRequestSchema } from "./generate-test-request";
import {
  AI_TEST_DRAFT_OUTPUT_JSON_SCHEMA,
  aiTestDraftOutputSchema,
} from "./test-drafts";

describe("AI test draft schemas", () => {
  it("produces a strict JSON Schema accepted by the OpenRouter boundary", () => {
    const request = buildOpenRouterChatRequest({
      model: "acme/structured",
      messages: [{ role: "user", content: "Generate drafts" }],
      output: {
        name: "api_test_drafts_v1",
        schema: AI_TEST_DRAFT_OUTPUT_JSON_SCHEMA,
        parse: (value) => aiTestDraftOutputSchema.parse(value),
      },
      provider: { allowFallbacks: false },
      privacy: { dataCollection: "deny" },
      maxOutputTokens: 1_000,
    });

    expect(request.response_format).toMatchObject({
      type: "json_schema",
      json_schema: { strict: true },
    });
  });

  it("rejects privacy relaxation and contradictory fallback or token limits", () => {
    const base = {
      model: "acme/structured",
      fallbackModels: ["acme/fallback"],
      operation: {
        endpointId: "endpoint-1",
        method: "GET",
        path: "/health",
        summary: "Health",
        description: "",
        tags: [],
        parameters: [],
        authentication: [],
        requestBody: null,
        responses: [],
      },
      goals: ["happy-path"],
      limits: {
        maxCases: 3,
        maxAssertionsPerCase: 4,
        maxOutputTokens: 1_000,
        maxTotalTokens: 1_000,
        maxCostUsd: 0.1,
        timeoutMs: 10_000,
      },
      provider: {
        allowFallbacks: false,
        maxPromptUsdPerMillionTokens: 10,
        maxCompletionUsdPerMillionTokens: 20,
      },
      privacy: {
        dataCollection: "allow",
        zeroDataRetention: true,
        shareRequestBodies: false,
        shareResponseBodies: false,
      },
    };

    expect(generateTestDraftRequestSchema.safeParse(base).success).toBe(false);
  });
});
