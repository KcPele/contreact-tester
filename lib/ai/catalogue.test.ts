import { describe, expect, it } from "vitest";
import type { NormalizedAiModel } from "./types";
import { serializeSafeModelCatalogue } from "./catalogue";

describe("serializeSafeModelCatalogue", () => {
  it("copies only the normalized browser-safe allowlist", () => {
    const model = {
      id: "acme/model",
      authorId: "acme",
      name: "Model",
      description: "Safe description",
      deprecated: false,
      contextLength: 32_000,
      maxOutputTokens: 4_000,
      inputModalities: ["text"],
      outputModalities: ["text"],
      supportedParameters: ["structured_outputs"],
      capabilities: {
        textOutput: true,
        jsonMode: true,
        structuredOutput: true,
        tools: false,
      },
      pricing: {
        promptUsdPerMillionTokens: 1,
        completionUsdPerMillionTokens: 2,
        cacheReadUsdPerMillionTokens: null,
        cacheWriteUsdPerMillionTokens: null,
        requestUsd: null,
        imageUsd: null,
      },
      apiKey: "must-not-escape",
      rawUpstream: { authorization: "Bearer secret" },
    } as NormalizedAiModel & { apiKey: string; rawUpstream: unknown };

    const serialized = serializeSafeModelCatalogue([model]);

    expect(serialized).toEqual([
      {
        id: "acme/model",
        authorId: "acme",
        name: "Model",
        description: "Safe description",
        createdAt: undefined,
        deprecatedAt: undefined,
        deprecated: false,
        contextLength: 32_000,
        maxOutputTokens: 4_000,
        inputModalities: ["text"],
        outputModalities: ["text"],
        supportedParameters: ["structured_outputs"],
        capabilities: {
          textOutput: true,
          jsonMode: true,
          structuredOutput: true,
          tools: false,
        },
        pricing: {
          promptUsdPerMillionTokens: 1,
          completionUsdPerMillionTokens: 2,
          cacheReadUsdPerMillionTokens: null,
          cacheWriteUsdPerMillionTokens: null,
          requestUsd: null,
          imageUsd: null,
        },
      },
    ]);
    expect(JSON.stringify(serialized)).not.toMatch(/must-not-escape|authorization/);
  });
});
