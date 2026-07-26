import type { EndpointConfig } from "@/lib/endpoints/types";
import { addSkip, createGenerationContext, resultFrom } from "./generation-context";
import { generateSchemaValues } from "./schema-values";
import type { BoundaryGenerationOptions, BoundaryGenerationResult } from "./types";

export function generateEndpointBoundaryValues(
  endpoint: Pick<EndpointConfig, "id" | "parameterDefinitions" | "requestBodyDefinition">,
  options: BoundaryGenerationOptions = {}
): BoundaryGenerationResult {
  const context = createGenerationContext(options);
  const withExample = (schema: unknown, example: unknown) => {
    if (example === undefined || schema === null || typeof schema !== "object" || Array.isArray(schema)) return schema;
    return Object.hasOwn(schema, "example") ? schema : { ...schema, example };
  };
  const generateSafely = (
    schema: unknown,
    provenance: Parameters<typeof generateSchemaValues>[2],
    example?: unknown
  ) => {
    try {
      generateSchemaValues(withExample(schema, example), context, provenance);
    } catch {
      addSkip(context, provenance, "schema-processing-error", "Malformed schema access was rejected safely.");
    }
  };
  for (const parameter of endpoint.parameterDefinitions ?? []) {
    const provenance = {
      endpointId: endpoint.id,
      source: "parameter",
      name: parameter.name,
      location: parameter.location,
      schemaPath: "$",
    } as const;
    generateSafely(parameter.schema, provenance, parameter.example);
  }
  if (endpoint.requestBodyDefinition?.schema !== undefined) {
    generateSafely(endpoint.requestBodyDefinition.schema, {
      endpointId: endpoint.id,
      source: "request-body",
      schemaPath: "$",
    }, endpoint.requestBodyDefinition.example);
  }
  return resultFrom(context);
}

export type {
  BoundaryGenerationOptions,
  BoundaryGenerationResult,
  GeneratedBoundaryValue,
  GenerationCategory,
  GenerationLimits,
  GenerationProvenance,
  GenerationSkip,
} from "./types";
