import { describe, expect, it } from "vitest";
import type { NormalizedAiModel } from "./types";
import { evaluateModelPolicy } from "./model-policy";

function model(
  id: string,
  overrides: Partial<NormalizedAiModel> = {}
): NormalizedAiModel {
  return {
    id,
    authorId: id.split("/")[0],
    name: id,
    deprecated: false,
    contextLength: 32_000,
    maxOutputTokens: 8_000,
    inputModalities: ["text"],
    outputModalities: ["text"],
    supportedParameters: ["structured_outputs", "tools"],
    capabilities: {
      textOutput: true,
      jsonMode: true,
      structuredOutput: true,
      tools: true,
    },
    pricing: {
      promptUsdPerMillionTokens: 1,
      completionUsdPerMillionTokens: 2,
      cacheReadUsdPerMillionTokens: null,
      cacheWriteUsdPerMillionTokens: null,
      requestUsd: null,
      imageUsd: null,
    },
    ...overrides,
  };
}

describe("evaluateModelPolicy", () => {
  it("requires structured text for generation and tools for agent runs", () => {
    const structuredOnly = model("alpha/structured", {
      capabilities: {
        textOutput: true,
        jsonMode: true,
        structuredOutput: true,
        tools: false,
      },
    });
    const noStructured = model("beta/plain", {
      capabilities: {
        textOutput: true,
        jsonMode: true,
        structuredOutput: false,
        tools: true,
      },
    });

    const generation = evaluateModelPolicy(
      [noStructured, structuredOnly],
      "generation",
      {}
    );
    expect(generation.eligible.map(({ id }) => id)).toEqual(["alpha/structured"]);
    expect(generation.disabled[0]).toMatchObject({
      model: { id: "beta/plain" },
      reasons: [{ code: "structured_output_required" }],
    });

    const agent = evaluateModelPolicy([structuredOnly], "agent", {});
    expect(agent.eligible).toEqual([]);
    expect(agent.disabled[0].reasons).toMatchObject([{ code: "tools_required" }]);
  });

  it("enforces organization lists, lifecycle, limits, and maximum prices", () => {
    const blocked = model("blocked/legacy", {
      deprecated: true,
      contextLength: 1_000,
      maxOutputTokens: 100,
      capabilities: {
        textOutput: false,
        jsonMode: false,
        structuredOutput: false,
        tools: false,
      },
      pricing: {
        promptUsdPerMillionTokens: 9,
        completionUsdPerMillionTokens: 12,
        cacheReadUsdPerMillionTokens: null,
        cacheWriteUsdPerMillionTokens: null,
        requestUsd: null,
        imageUsd: null,
      },
    });

    const result = evaluateModelPolicy([blocked], "agent", {
      allowedModelIds: ["approved/model"],
      deniedModelIds: ["blocked/legacy"],
      allowedAuthors: ["approved"],
      deniedAuthors: ["blocked"],
      minContextLength: 16_000,
      minOutputTokens: 2_000,
      maxPromptUsdPerMillionTokens: 2,
      maxCompletionUsdPerMillionTokens: 4,
    });

    expect(result.disabled[0].reasons.map(({ code }) => code)).toEqual([
      "model_not_allowed",
      "model_denied",
      "author_not_allowed",
      "author_denied",
      "deprecated",
      "text_output_required",
      "structured_output_required",
      "tools_required",
      "context_too_small",
      "output_too_small",
      "prompt_price_too_high",
      "completion_price_too_high",
    ]);
  });

  it("ranks eligible models by known price, then context window", () => {
    const expensive = model("alpha/expensive", {
      contextLength: 100_000,
      pricing: {
        ...model("fixture/base").pricing,
        promptUsdPerMillionTokens: 5,
        completionUsdPerMillionTokens: 10,
      },
    });
    const cheapSmall = model("beta/cheap-small", { contextLength: 16_000 });
    const cheapLarge = model("gamma/cheap-large", { contextLength: 64_000 });

    expect(
      evaluateModelPolicy([expensive, cheapSmall, cheapLarge], "generation", {})
        .eligible.map(({ id }) => id)
    ).toEqual(["gamma/cheap-large", "beta/cheap-small", "alpha/expensive"]);
  });
});
