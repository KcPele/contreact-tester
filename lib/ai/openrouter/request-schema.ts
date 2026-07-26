import { z } from "zod";

const identifier = z.string().trim().min(1).max(128);
const modelId = z.string().trim().min(1).max(256);
const boundedText = z.string().max(1_000_000);

const strictObjectJsonSchema = z.object({
  type: z.literal("object"),
  properties: z.record(z.string(), z.unknown()),
  required: z.array(z.string()),
  additionalProperties: z.literal(false),
}).passthrough().superRefine((schema, context) => {
  const propertyNames = Object.keys(schema.properties).sort();
  const requiredNames = [...schema.required].sort();
  if (
    propertyNames.length !== requiredNames.length ||
    propertyNames.some((name, index) => name !== requiredNames[index])
  ) {
    context.addIssue({
      code: "custom",
      message: "Strict object schemas must require every declared property.",
      path: ["required"],
    });
  }
});

const assistantToolCallSchema = z.object({
  id: identifier,
  type: z.literal("function"),
  function: z.object({ name: identifier, arguments: boundedText }),
});

const messageSchema = z.union([
  z.object({
    role: z.enum(["system", "user"]),
    content: boundedText,
    name: identifier.optional(),
  }),
  z.object({
    role: z.literal("assistant"),
    content: boundedText.nullable(),
    tool_calls: z.array(assistantToolCallSchema).min(1).max(128).optional(),
    name: identifier.optional(),
  }).superRefine((message, context) => {
    if (!message.content && !message.tool_calls?.length) {
      context.addIssue({ code: "custom", message: "Assistant messages cannot be empty." });
    }
  }),
  z.object({
    role: z.literal("tool"),
    content: boundedText,
    tool_call_id: identifier,
    name: identifier.optional(),
  }),
]);

const toolChoiceSchema = z.union([
  z.enum(["none", "auto"]),
  z.object({
    type: z.literal("function"),
    function: z.object({ name: identifier }),
  }),
]);

export const openRouterChatRequestSchema = z.object({
  model: modelId,
  models: z.array(modelId).min(1).max(20).optional(),
  messages: z.array(messageSchema).min(1).max(1_000),
  response_format: z.object({
    type: z.literal("json_schema"),
    json_schema: z.object({
      name: identifier,
      strict: z.literal(true),
      schema: strictObjectJsonSchema,
    }),
  }),
  tools: z.array(z.object({
    type: z.literal("function"),
    function: z.object({
      name: identifier,
      description: z.string().max(10_000).optional(),
      parameters: strictObjectJsonSchema,
    }),
  })).max(128).optional(),
  tool_choice: toolChoiceSchema.optional(),
  provider: z.object({
    allow_fallbacks: z.boolean(),
    only: z.array(identifier).optional(),
    ignore: z.array(identifier).optional(),
    order: z.array(identifier).optional(),
    require_parameters: z.boolean(),
    data_collection: z.literal("deny"),
    zdr: z.boolean().optional(),
    max_price: z.object({
      prompt: z.number().finite().nonnegative().optional(),
      completion: z.number().finite().nonnegative().optional(),
    }).optional(),
  }),
  temperature: z.number().finite().min(0).max(2),
  max_completion_tokens: z.number().int().positive().max(1_000_000),
  user: z.string().trim().min(1).max(256).optional(),
  stream: z.literal(false),
}).superRefine((request, context) => {
  const toolNames = request.tools?.map((tool) => tool.function.name) ?? [];
  if (new Set(toolNames).size !== toolNames.length) {
    context.addIssue({
      code: "custom",
      message: "Tool names must be unique.",
      path: ["tools"],
    });
  }
  if (
    request.tool_choice &&
    typeof request.tool_choice === "object" &&
    !toolNames.includes(request.tool_choice.function.name)
  ) {
    context.addIssue({
      code: "custom",
      message: "Named tool choice must reference a declared tool.",
      path: ["tool_choice"],
    });
  }
});

export type OpenRouterChatRequest = z.infer<typeof openRouterChatRequestSchema>;

export const openRouterCompletionTimeoutSchema = z.number().int().min(1).max(120_000);
