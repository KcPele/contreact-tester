import type {
  AiCompletionInput,
  AiCompletionResult,
  AiMessage,
  AiToolChoice,
} from "../types";
import { AiGatewayError } from "../errors";
import { invalidOpenRouterOutput, mapOpenRouterEmbeddedError } from "./errors";
import { toOpenRouterProviderPreferences } from "./provider";
import { openRouterChatRequestSchema } from "./request-schema";
import { openRouterChatResponseSchema } from "./schemas";

function messageToOpenRouter(message: AiMessage) {
  if (message.role === "tool") {
    return {
      role: message.role,
      content: message.content,
      tool_call_id: message.toolCallId,
      ...(message.name ? { name: message.name } : {}),
    };
  }
  if (message.role === "assistant" && message.toolCalls?.length) {
    return {
      role: message.role,
      content: message.content ?? null,
      tool_calls: message.toolCalls.map((call) => ({
        id: call.id,
        type: "function" as const,
        function: { name: call.name, arguments: JSON.stringify(call.arguments) },
      })),
      ...(message.name ? { name: message.name } : {}),
    };
  }
  return {
    role: message.role,
    content: message.content ?? "",
    ...(message.name ? { name: message.name } : {}),
  };
}

function toolChoiceToOpenRouter(choice: AiToolChoice | undefined) {
  if (choice === undefined || typeof choice === "string") return choice;
  return { type: "function" as const, function: { name: choice.name } };
}

export function buildOpenRouterChatRequest<T>(input: AiCompletionInput<T>) {
  const request = {
    model: input.model,
    models: input.fallbackModels?.length ? input.fallbackModels : undefined,
    messages: input.messages.map(messageToOpenRouter),
    response_format: {
      type: "json_schema" as const,
      json_schema: {
        name: input.output.name,
        strict: true,
        schema: input.output.schema,
      },
    },
    tools: input.tools?.map((tool) => ({
      type: "function" as const,
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    })),
    tool_choice: toolChoiceToOpenRouter(input.toolChoice),
    provider: toOpenRouterProviderPreferences(input.provider, input.privacy),
    temperature: input.temperature ?? 0.2,
    max_completion_tokens: input.maxOutputTokens,
    user: input.userId,
    stream: false,
  };
  const parsed = openRouterChatRequestSchema.safeParse(request);
  if (!parsed.success) {
    throw new AiGatewayError({
      code: "policy_blocked",
      message: "AI completion request violates the gateway contract.",
      cause: parsed.error,
    });
  }
  return parsed.data;
}

function parseToolArguments(value: string): unknown {
  try {
    const parsed = JSON.parse(value) as unknown;
    const queue: Array<{ value: unknown; depth: number }> = [{ value: parsed, depth: 0 }];
    let visited = 0;
    while (queue.length > 0) {
      const current = queue.pop();
      if (!current) break;
      visited += 1;
      if (visited > 5_000 || current.depth > 12) throw new Error("Tool arguments are too complex.");
      if (current.value && typeof current.value === "object") {
        for (const child of Object.values(current.value as Record<string, unknown>)) {
          queue.push({ value: child, depth: current.depth + 1 });
        }
      }
    }
    return parsed;
  } catch (error) {
    throw invalidOpenRouterOutput(error);
  }
}

export function parseOpenRouterCompletion<T>(
  value: unknown,
  input: AiCompletionInput<T>,
  durationMs: number
): AiCompletionResult<T> {
  const parsed = openRouterChatResponseSchema.safeParse(value);
  if (!parsed.success) throw invalidOpenRouterOutput(parsed.error);
  const response = parsed.data;
  const choice = response.choices[0];
  if (choice.error || choice.finish_reason === "error") {
    throw mapOpenRouterEmbeddedError(choice.error);
  }
  const content = choice.message.content ?? undefined;
  const rawToolCalls = choice.message.tool_calls ?? [];
  if (content === undefined && rawToolCalls.length === 0) {
    throw invalidOpenRouterOutput();
  }
  let output: T | undefined;

  if (content !== undefined) {
    try {
      output = input.output.parse(JSON.parse(content));
    } catch (error) {
      throw invalidOpenRouterOutput(error);
    }
  }

  return {
    id: response.id,
    requestedModel: input.model,
    resolvedModel: response.model,
    provider: response.provider,
    output,
    content,
    toolCalls: rawToolCalls.map((call) => ({
      id: call.id,
      name: call.function.name,
      arguments: parseToolArguments(call.function.arguments),
    })),
    finishReason: choice.finish_reason ?? "unknown",
    usage: {
      promptTokens: response.usage.prompt_tokens,
      completionTokens: response.usage.completion_tokens,
      reasoningTokens: response.usage.completion_tokens_details?.reasoning_tokens ?? 0,
      cachedTokens: response.usage.prompt_tokens_details?.cached_tokens ?? 0,
      totalTokens: response.usage.total_tokens,
    },
    cost: {
      reportedUsd: response.usage.cost,
      upstreamInferenceUsd: response.usage.cost_details?.upstream_inference_cost,
    },
    durationMs,
  };
}
