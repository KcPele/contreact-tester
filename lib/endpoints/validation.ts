import { z } from "zod";

export const httpMethodSchema = z.enum([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
]);

export const endpointQueryParamSchema = z.object({
  name: z.string(),
  value: z.string(),
  required: z.boolean(),
  enabled: z.boolean(),
  style: z.string().optional(),
  explode: z.boolean().optional(),
});

const forbiddenSchemaKeys = new Set(["__proto__", "prototype", "constructor"]);

const boundedSchemaEvidence = z.unknown().superRefine((value, context) => {
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(value);
  } catch {
    context.addIssue({ code: "custom", message: "Schema evidence must be JSON serializable" });
    return;
  }
  if (serialized === undefined || serialized.length > 131_072) {
    context.addIssue({ code: "custom", message: "Schema evidence exceeds the 128 KiB limit" });
    return;
  }
  const stack: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  let nodes = 0;
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current.value !== "object" || current.value === null) continue;
    nodes += 1;
    if (nodes > 5_000 || current.depth > 24) {
      context.addIssue({ code: "custom", message: "Schema evidence is too complex" });
      return;
    }
    for (const [key, child] of Object.entries(current.value)) {
      if (forbiddenSchemaKeys.has(key)) {
        context.addIssue({ code: "custom", message: "Schema evidence contains an unsafe key" });
        return;
      }
      stack.push({ value: child, depth: current.depth + 1 });
    }
  }
});

export const endpointParameterDefinitionSchema = z.object({
  name: z.string().min(1).max(256),
  location: z.enum(["path", "query", "header", "cookie"]),
  required: z.boolean(),
  description: z.string().max(8_192).optional(),
  schema: boundedSchemaEvidence.optional(),
  example: boundedSchemaEvidence.optional(),
});

export const endpointRequestBodyDefinitionSchema = z.object({
  required: z.boolean(),
  contentType: z.string().max(256).optional(),
  schema: boundedSchemaEvidence.optional(),
  example: boundedSchemaEvidence.optional(),
});

export const endpointResponseDefinitionSchema = z.object({
  status: z.string(),
  description: z.string(),
  contentType: z.string().optional(),
  example: z.string().optional(),
  schema: boundedSchemaEvidence.optional(),
});

export const endpointImportMetaSchema = z.object({
  sourceId: z.string(),
  sourceTitle: z.string(),
  sourceHash: z.string(),
  operationKey: z.string(),
  baselineHash: z.string(),
  importedAt: z.string(),
});

export const endpointExtrasSchema = z.object({
  pathParams: z.record(z.string(), z.string()).optional(),
  queryParams: z.array(endpointQueryParamSchema).optional(),
  parameterDefinitions: z.array(endpointParameterDefinitionSchema).max(1_000).optional(),
  headers: z.record(z.string(), z.string()).optional(),
  requestContentType: z.string().optional(),
  requestBodyDefinition: endpointRequestBodyDefinitionSchema.optional(),
  responseDefinitions: z.array(endpointResponseDefinitionSchema).optional(),
  importMeta: endpointImportMetaSchema.optional(),
});

export const endpointMetadataSchema = endpointExtrasSchema.omit({ headers: true });
