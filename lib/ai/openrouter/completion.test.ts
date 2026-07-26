import { describe, expect, it } from "vitest";
import type { AiCompletionInput } from "../types";
import {
  buildOpenRouterChatRequest,
  parseOpenRouterCompletion,
} from "./completion";
import { AiGatewayError } from "../errors";

function input(): AiCompletionInput<{ cases: number }> {
  return {
    model: "primary/model",
    fallbackModels: ["fallback/one", "fallback/two"],
    messages: [
      { role: "system", content: "system-v1" },
      { role: "user", content: "design tests" },
      {
        role: "assistant",
        toolCalls: [{ id: "call-1", name: "list_endpoints", arguments: { backendId: "b-1" } }],
      },
      { role: "tool", content: "tool result", toolCallId: "call-1" },
    ],
    output: {
      name: "test_plan_v1",
      schema: {
        type: "object",
        properties: { cases: { type: "number" } },
        required: ["cases"],
        additionalProperties: false,
      },
      parse: (value) => {
        if (
          typeof value !== "object" ||
          value === null ||
          typeof (value as { cases?: unknown }).cases !== "number"
        ) {
          throw new Error("invalid cases");
        }
        return value as { cases: number };
      },
    },
    tools: [
      {
        name: "list_endpoints",
        description: "List endpoint summaries",
        parameters: {
          type: "object",
          properties: {},
          required: [],
          additionalProperties: false,
        },
      },
    ],
    toolChoice: { name: "list_endpoints" },
    provider: {
      allowFallbacks: false,
      allowedProviders: ["openai", "anthropic"],
      deniedProviders: ["unsafe-provider"],
      order: ["anthropic", "openai"],
      maxPromptUsdPerMillionTokens: 3,
      maxCompletionUsdPerMillionTokens: 6,
    },
    privacy: { dataCollection: "deny", zeroDataRetention: true },
    maxOutputTokens: 2_000,
    userId: "pseudonymous-user",
  };
}

describe("OpenRouter completion mapping", () => {
  it("creates a strict structured request with typed tools and privacy routing", () => {
    expect(buildOpenRouterChatRequest(input())).toEqual({
      model: "primary/model",
      models: ["fallback/one", "fallback/two"],
      messages: [
        { role: "system", content: "system-v1" },
        { role: "user", content: "design tests" },
        {
          role: "assistant",
          content: null,
          tool_calls: [{
            id: "call-1",
            type: "function",
            function: {
              name: "list_endpoints",
              arguments: '{"backendId":"b-1"}',
            },
          }],
        },
        { role: "tool", content: "tool result", tool_call_id: "call-1" },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "test_plan_v1",
          strict: true,
          schema: input().output.schema,
        },
      },
      tools: [
        {
          type: "function",
          function: {
            name: "list_endpoints",
            description: "List endpoint summaries",
            parameters: {
              type: "object",
              properties: {},
              required: [],
              additionalProperties: false,
            },
          },
        },
      ],
      tool_choice: { type: "function", function: { name: "list_endpoints" } },
      provider: {
        allow_fallbacks: false,
        only: ["openai", "anthropic"],
        ignore: ["unsafe-provider"],
        order: ["anthropic", "openai"],
        require_parameters: true,
        data_collection: "deny",
        zdr: true,
        max_price: { prompt: 3, completion: 6 },
      },
      temperature: 0.2,
      max_completion_tokens: 2_000,
      user: "pseudonymous-user",
      stream: false,
    });
  });

  it("validates structured output and captures tools, usage, and reported cost", () => {
    const result = parseOpenRouterCompletion(
      {
        id: "generation-1",
        model: "fallback/one",
        provider: "Example Provider",
        choices: [
          {
            finish_reason: "tool_calls",
            message: {
              role: "assistant",
              content: '{"cases":3}',
              tool_calls: [
                {
                  id: "call-2",
                  type: "function",
                  function: { name: "list_endpoints", arguments: '{"limit":5}' },
                },
              ],
            },
          },
        ],
        usage: {
          prompt_tokens: 100,
          completion_tokens: 20,
          total_tokens: 120,
          prompt_tokens_details: { cached_tokens: 25 },
          completion_tokens_details: { reasoning_tokens: 4 },
          cost: 0.004,
          cost_details: { upstream_inference_cost: 0.003 },
        },
      },
      input(),
      345
    );

    expect(result).toMatchObject({
      id: "generation-1",
      requestedModel: "primary/model",
      resolvedModel: "fallback/one",
      provider: "Example Provider",
      output: { cases: 3 },
      toolCalls: [{ id: "call-2", name: "list_endpoints", arguments: { limit: 5 } }],
      finishReason: "tool_calls",
      usage: {
        promptTokens: 100,
        completionTokens: 20,
        reasoningTokens: 4,
        cachedTokens: 25,
        totalTokens: 120,
      },
      cost: { reportedUsd: 0.004, upstreamInferenceUsd: 0.003 },
      durationMs: 345,
    });
  });

  it("rejects an empty completion that contains neither output nor tool calls", () => {
    expect(() =>
      parseOpenRouterCompletion(
        {
          id: "generation-empty",
          model: "primary/model",
          choices: [
            {
              finish_reason: "stop",
              message: { role: "assistant", content: null },
            },
          ],
          usage: {
            prompt_tokens: 10,
            completion_tokens: 0,
            total_tokens: 10,
          },
        },
        input(),
        10
      )
    ).toThrow(AiGatewayError);
  });

  it("rejects response and tool schemas that are not strict root objects", () => {
    const invalid = input();
    invalid.output.schema = { type: "object", properties: {} };

    expect(() => buildOpenRouterChatRequest(invalid)).toThrow(AiGatewayError);

    const invalidTool = input();
    invalidTool.tools![0].parameters = {
      type: "object",
      properties: { id: { type: "string" } },
      required: [],
      additionalProperties: false,
    };
    expect(() => buildOpenRouterChatRequest(invalidTool)).toThrow(AiGatewayError);
  });

  it("rejects duplicate tools and named choices for undeclared tools", () => {
    const undeclared = input();
    undeclared.toolChoice = { name: "missing_tool" };
    expect(() => buildOpenRouterChatRequest(undeclared)).toThrow(AiGatewayError);

    const duplicate = input();
    duplicate.tools = [duplicate.tools![0], duplicate.tools![0]];
    expect(() => buildOpenRouterChatRequest(duplicate)).toThrow(AiGatewayError);
  });

  it("maps embedded provider failures instead of accepting partial output", () => {
    expect(() =>
      parseOpenRouterCompletion(
        {
          id: "generation-partial",
          model: "primary/model",
          choices: [{
            finish_reason: "error",
            error: {
              message: "raw provider detail",
              metadata: { error_type: "rate_limit_exceeded" },
            },
            message: { role: "assistant", content: '{"cases":' },
          }],
          usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
        },
        input(),
        10
      )
    ).toThrow(expect.objectContaining({ code: "rate_limited" }));
  });

  it("rejects excessively deep provider tool arguments before dispatch", () => {
    let nested: Record<string, unknown> = { value: true };
    for (let depth = 0; depth < 14; depth += 1) nested = { child: nested };
    expect(() => parseOpenRouterCompletion({
      id: "generation-deep", model: "primary/model",
      choices: [{
        finish_reason: "tool_calls",
        message: { role: "assistant", content: null, tool_calls: [{
          id: "call-deep", type: "function",
          function: { name: "list_endpoints", arguments: JSON.stringify(nested) },
        }] },
      }],
      usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
    }, input(), 10)).toThrow(AiGatewayError);
  });
});
