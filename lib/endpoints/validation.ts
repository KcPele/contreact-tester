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

export const endpointResponseDefinitionSchema = z.object({
  status: z.string(),
  description: z.string(),
  contentType: z.string().optional(),
  example: z.string().optional(),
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
  headers: z.record(z.string(), z.string()).optional(),
  requestContentType: z.string().optional(),
  responseDefinitions: z.array(endpointResponseDefinitionSchema).optional(),
  importMeta: endpointImportMetaSchema.optional(),
});

export const endpointMetadataSchema = endpointExtrasSchema.omit({ headers: true });
