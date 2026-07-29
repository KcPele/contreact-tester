import type { EndpointConfig } from "@/lib/endpoints/types";
import type { PortableEndpointDefinition } from "@/lib/testing/project-manifest";

/**
 * Rehydrates a portable endpoint definition into the runtime `EndpointConfig`
 * the shared runner expects.
 *
 * The manifest deliberately stores a pathname only — no origin, credentials,
 * query string, or fragment. The base URL arrives separately from the runtime
 * environment, so a committed project can never carry a target host.
 */
export function portableEndpointToConfig(
  definition: PortableEndpointDefinition
): EndpointConfig {
  const queryParams = definition.parameters
    .filter((parameter) => parameter.location === "query")
    .map((parameter) => ({
      name: parameter.name,
      value: "",
      required: parameter.required,
      enabled: parameter.required,
    }));

  const pathParams = Object.fromEntries(
    definition.parameters
      .filter((parameter) => parameter.location === "path")
      .map((parameter) => [parameter.name, ""])
  );

  return {
    id: definition.id,
    name: definition.name,
    method: definition.method,
    url: definition.path,
    body: "",
    backendId: definition.backendId,
    pathParams,
    queryParams,
    parameterDefinitions: definition.parameters.map((parameter) => ({
      name: parameter.name,
      location: parameter.location,
      required: parameter.required,
      description: "",
      schema: parameter.schema,
    })),
    requestContentType: definition.requestContentType,
    requestBodyDefinition: definition.requestBody
      ? {
          required: definition.requestBody.required,
          contentType: definition.requestBody.contentType,
          schema: definition.requestBody.schema,
        }
      : undefined,
    responseDefinitions: definition.responses.map((response) => ({
      status: response.status,
      description: "",
      contentType: response.contentType,
      schema: response.schema,
    })),
  };
}
