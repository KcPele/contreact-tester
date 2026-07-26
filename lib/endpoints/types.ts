export type HttpMethod =
  | "GET"
  | "POST"
  | "PUT"
  | "PATCH"
  | "DELETE"
  | "HEAD"
  | "OPTIONS";

export type EndpointQueryParam = {
  name: string;
  value: string;
  required: boolean;
  enabled: boolean;
  style?: string;
  explode?: boolean;
};

export type EndpointParameterDefinition = {
  name: string;
  location: "path" | "query" | "header" | "cookie";
  required: boolean;
  description?: string;
  schema?: unknown;
  example?: unknown;
};

export type EndpointRequestBodyDefinition = {
  required: boolean;
  contentType?: string;
  schema?: unknown;
  example?: unknown;
};

export type EndpointResponseDefinition = {
  status: string;
  description: string;
  contentType?: string;
  example?: string;
  schema?: unknown;
};

export type EndpointImportMeta = {
  sourceId: string;
  sourceTitle: string;
  sourceHash: string;
  operationKey: string;
  baselineHash: string;
  importedAt: string;
};

export type EndpointConfig = {
  id: string;
  name: string;
  method: HttpMethod;
  /** Absolute URL, or a "/path" resolved against the profile's base URL. */
  url: string;
  /** Raw JSON body text — empty for methods without a body. */
  body: string;
  /** Backend profile this endpoint belongs to (legacy: default profile). */
  backendId?: string;
  /** Values substituted into {name} path templates at Play time. */
  pathParams?: Record<string, string>;
  /** Structured query values appended and encoded at Play time. */
  queryParams?: EndpointQueryParam[];
  /** Bounded OpenAPI metadata used for deterministic case generation. */
  parameterDefinitions?: EndpointParameterDefinition[];
  /** Per-endpoint request headers. Secrets stored here are team-persisted. */
  headers?: Record<string, string>;
  requestContentType?: string;
  requestBodyDefinition?: EndpointRequestBodyDefinition;
  /** Imported response documentation/examples; live responses remain separate. */
  responseDefinitions?: EndpointResponseDefinition[];
  /** Provenance used for safe, non-destructive OpenAPI re-imports. */
  importMeta?: EndpointImportMeta;
};

export function methodAllowsBody(method: HttpMethod): boolean {
  return method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
}
