import type {
  EndpointParameterDefinition,
  EndpointQueryParam,
  EndpointRequestBodyDefinition,
  EndpointResponseDefinition,
  HttpMethod,
} from "@/lib/endpoints/types";

export type ParsedAuthHint = {
  name: string;
  kind: "bearer" | "basic" | "apiKey" | "oauth2" | "openId" | "mutualTLS" | "unknown";
  location?: "header" | "query" | "cookie";
  parameterName?: string;
};

export type ParsedOperation = {
  key: string;
  method: HttpMethod;
  path: string;
  operationId?: string;
  summary: string;
  tag: string;
  serverUrls: string[];
  bodyTemplate: string;
  requestContentType?: string;
  pathParams: Record<string, string>;
  queryParams: EndpointQueryParam[];
  parameterDefinitions: EndpointParameterDefinition[];
  headers: Record<string, string>;
  responses: EndpointResponseDefinition[];
  requestBodyDefinition?: EndpointRequestBodyDefinition;
  auth: ParsedAuthHint[];
  warnings: string[];
};

export type ParsedSpec = {
  sourceId: string;
  sourceHash: string;
  title: string;
  version: string;
  baseUrls: string[];
  operations: ParsedOperation[];
  warnings: string[];
};

export class OpenApiImportError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "invalid-json"
      | "unsupported-version"
      | "empty-spec"
      | "limit-exceeded"
  ) {
    super(message);
    this.name = "OpenApiImportError";
  }
}
