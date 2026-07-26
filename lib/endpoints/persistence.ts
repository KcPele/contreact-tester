import type {
  EndpointConfig,
  EndpointImportMeta,
  EndpointParameterDefinition,
  EndpointQueryParam,
  EndpointRequestBodyDefinition,
  EndpointResponseDefinition,
} from "./types";
import { endpointMetadataSchema } from "./validation";

const META_KEY = "__contract_tester_endpoint_meta__";

type EndpointExtras = {
  pathParams?: Record<string, string>;
  queryParams?: EndpointQueryParam[];
  parameterDefinitions?: EndpointParameterDefinition[];
  requestContentType?: string;
  requestBodyDefinition?: EndpointRequestBodyDefinition;
  responseDefinitions?: EndpointResponseDefinition[];
  importMeta?: EndpointImportMeta;
};

export function encodeEndpointHeaders(
  endpoint: Pick<EndpointConfig, "headers"> & EndpointExtras
): Record<string, string> {
  const extras: EndpointExtras = {
    pathParams: endpoint.pathParams,
    queryParams: endpoint.queryParams,
    parameterDefinitions: endpoint.parameterDefinitions,
    requestContentType: endpoint.requestContentType,
    requestBodyDefinition: endpoint.requestBodyDefinition,
    responseDefinitions: endpoint.responseDefinitions,
    importMeta: endpoint.importMeta,
  };
  const hasExtras = Object.values(extras).some((value) => value !== undefined);
  const headers = Object.fromEntries(
    Object.entries(endpoint.headers ?? {}).filter(([name]) => name !== META_KEY)
  );
  return {
    ...headers,
    ...(hasExtras ? { [META_KEY]: JSON.stringify(extras) } : {}),
  };
}

export function decodeEndpointHeaders(value: unknown): {
  headers: Record<string, string>;
} & EndpointExtras {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { headers: {} };
  }
  const stored = value as Record<string, unknown>;
  const headers = Object.fromEntries(
    Object.entries(stored).filter(
      (entry): entry is [string, string] =>
        entry[0] !== META_KEY && typeof entry[1] === "string"
    )
  );
  const rawMeta = stored[META_KEY];
  if (typeof rawMeta !== "string") return { headers };
  try {
    const parsed = endpointMetadataSchema.safeParse(JSON.parse(rawMeta));
    return parsed.success ? { headers, ...parsed.data } : { headers };
  } catch {
    return { headers };
  }
}
