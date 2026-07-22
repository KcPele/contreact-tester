import { describe, expect, it } from "vitest";
import { normalizeOpenRouterModel } from "./normalize-model";

describe("normalizeOpenRouterModel", () => {
  it("normalizes current catalogue metadata, capabilities, limits, and per-token pricing", () => {
    const normalized = normalizeOpenRouterModel(
      {
        id: "acme/structured-agent",
        name: "Structured Agent",
        description: "A model",
        created: 1_700_000_000,
        expiration_date: "2025-12-31T00:00:00.000Z",
        context_length: 128_000,
        architecture: {
          modality: "text+image->text",
          input_modalities: ["text", "image"],
          output_modalities: ["text"],
        },
        top_provider: {
          context_length: 120_000,
          max_completion_tokens: 16_384,
        },
        supported_parameters: [
          "structured_outputs",
          "response_format",
          "tools",
          "tool_choice",
        ],
        pricing: {
          prompt: "0.000002",
          completion: "0.000006",
          request: "0.01",
          image: "0.002",
          input_cache_read: "0.0000005",
          input_cache_write: "0.000001",
        },
      },
      new Date("2026-07-22T00:00:00.000Z")
    );

    expect(normalized).toMatchObject({
      id: "acme/structured-agent",
      authorId: "acme",
      name: "Structured Agent",
      createdAt: "2023-11-14T22:13:20.000Z",
      deprecatedAt: "2025-12-31T00:00:00.000Z",
      deprecated: true,
      contextLength: 128_000,
      maxOutputTokens: 16_384,
      inputModalities: ["text", "image"],
      outputModalities: ["text"],
      capabilities: {
        textOutput: true,
        jsonMode: true,
        structuredOutput: true,
        tools: true,
      },
      pricing: {
        promptUsdPerMillionTokens: 2,
        completionUsdPerMillionTokens: 6,
        cacheReadUsdPerMillionTokens: 0.5,
        cacheWriteUsdPerMillionTokens: 1,
        requestUsd: 0.01,
        imageUsd: 0.002,
      },
    });
  });

  it("falls back to architecture modality and preserves unknown prices as null", () => {
    const normalized = normalizeOpenRouterModel({
      id: "legacy/text-model",
      name: "Legacy",
      context_length: 8_192,
      architecture: { modality: "text->text" },
      supported_parameters: [],
      pricing: { prompt: "not-a-number", completion: "-1" },
    });

    expect(normalized.inputModalities).toEqual(["text"]);
    expect(normalized.outputModalities).toEqual(["text"]);
    expect(normalized.pricing.promptUsdPerMillionTokens).toBeNull();
    expect(normalized.pricing.completionUsdPerMillionTokens).toBeNull();
  });
});
