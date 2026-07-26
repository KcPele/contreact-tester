import type { AiOperationInput } from "@/lib/ai/redaction";
import type {
  EndpointConfig,
  EndpointParameterDefinition,
} from "@/lib/endpoints/types";
import { parseJsonPreserving } from "@/lib/json";

function relativePath(url: string): string {
  try {
    const parsed = new URL(url, "https://contract-tester.invalid");
    return `${parsed.pathname}${parsed.search}`
      .replace(/%7B/gi, "{")
      .replace(/%7D/gi, "}");
  } catch {
    const path = url.split("#", 1)[0];
    return path.startsWith("/") ? path : `/${path}`;
  }
}

function parseExample(value: string | undefined): unknown {
  if (!value) return null;
  try {
    return parseJsonPreserving(value);
  } catch {
    return value.slice(0, 8_000);
  }
}

function fallbackParameters(endpoint: EndpointConfig): EndpointParameterDefinition[] {
  const path = Object.entries(endpoint.pathParams ?? {}).map(([name, example]) => ({
    name,
    location: "path" as const,
    required: true,
    schema: { type: "string" },
    example,
  }));
  const query = (endpoint.queryParams ?? []).map((parameter) => ({
    name: parameter.name,
    location: "query" as const,
    required: parameter.required,
    schema: { type: "string" },
    example: parameter.value,
  }));
  return [...path, ...query];
}

function parameterExample(endpoint: EndpointConfig, parameter: EndpointParameterDefinition) {
  if (parameter.example !== undefined) return parameter.example;
  if (parameter.location === "path") return endpoint.pathParams?.[parameter.name] ?? null;
  if (parameter.location === "query") {
    return endpoint.queryParams?.find(({ name }) => name === parameter.name)?.value ?? null;
  }
  return null;
}

export function endpointToAiOperation(
  endpoint: EndpointConfig,
  options: { hasAuthentication: boolean }
): AiOperationInput {
  const definitions = endpoint.parameterDefinitions?.length
    ? endpoint.parameterDefinitions
    : fallbackParameters(endpoint);
  return {
    endpointId: endpoint.id,
    method: endpoint.method,
    path: relativePath(endpoint.url).split("?", 1)[0],
    summary: endpoint.name,
    description: endpoint.importMeta
      ? `Imported from ${endpoint.importMeta.sourceTitle}.`
      : "Manually configured endpoint.",
    tags: endpoint.importMeta ? [endpoint.importMeta.sourceTitle] : [],
    parameters: definitions.map((parameter) => ({
      name: parameter.name,
      location: parameter.location,
      required: parameter.required,
      description: parameter.description ?? "",
      schema: parameter.schema ?? { type: "string" },
      example: parameterExample(endpoint, parameter),
    })),
    authentication: options.hasAuthentication
      ? [{ kind: "unknown", location: "header", name: null }]
      : [],
    requestBody: endpoint.requestBodyDefinition
      ? {
          contentType: endpoint.requestBodyDefinition.contentType ??
            endpoint.requestContentType ?? "application/json",
          schema: endpoint.requestBodyDefinition.schema ?? null,
          example: endpoint.requestBodyDefinition.example ?? parseExample(endpoint.body),
        }
      : endpoint.body
        ? {
            contentType: endpoint.requestContentType ?? "application/json",
            schema: null,
            example: parseExample(endpoint.body),
          }
        : null,
    responses: (endpoint.responseDefinitions ?? []).map((response) => ({
      status: response.status,
      description: response.description,
      contentType: response.contentType ?? "application/json",
      schema: response.schema ?? null,
      example: parseExample(response.example),
    })),
  };
}
