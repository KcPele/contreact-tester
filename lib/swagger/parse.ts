import { parseJsonPreserving, stringifyJsonLossless } from "@/lib/json";
import type { HttpMethod } from "@/lib/endpoints/types";
import { stableHash, stableJson } from "./hash";
import { querySerialization } from "./query-style";
import {
  OpenApiImportError,
  type ParsedAuthHint,
  type ParsedOperation,
  type ParsedSpec,
} from "./types";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_OPERATIONS = 2_000;
const MAX_SCHEMA_DEPTH = 24;
const MAX_SCHEMA_NODES = 10_000;
const METHODS = new Set<HttpMethod>([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
]);

type JsonObject = Record<string, unknown>;
type ParseContext = {
  document: JsonObject;
  warnings: string[];
  schemaNodes: number;
};

function record(value: unknown): JsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : undefined;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function jsonPointer(document: JsonObject, ref: string): unknown {
  if (!ref.startsWith("#/")) return undefined;
  let current: unknown = document;
  for (const encoded of ref.slice(2).split("/")) {
    const key = encoded.replace(/~1/g, "/").replace(/~0/g, "~");
    const object = record(current);
    if (!object || !(key in object)) return undefined;
    current = object[key];
  }
  return current;
}

function dereference(
  value: unknown,
  context: ParseContext,
  stack: Set<string>,
  label: string
): { value: unknown; stack: Set<string> } {
  const object = record(value);
  if (!object || typeof object.$ref !== "string") return { value, stack };
  const ref = object.$ref;
  if (!ref.startsWith("#/")) {
    context.warnings.push(`${label}: external reference ${ref} was skipped.`);
    return { value: undefined, stack };
  }
  if (stack.has(ref)) return { value: null, stack };
  const target = jsonPointer(context.document, ref);
  if (target === undefined) {
    context.warnings.push(`${label}: reference ${ref} could not be resolved.`);
    return { value: undefined, stack };
  }
  const next = new Set(stack);
  next.add(ref);
  return { value: target, stack: next };
}

function firstExample(examples: unknown): unknown {
  const object = record(examples);
  if (!object) return undefined;
  for (const candidate of Object.values(object)) {
    const item = record(candidate);
    if (item && "value" in item) return item.value;
  }
  return undefined;
}

function schemaExample(
  input: unknown,
  context: ParseContext,
  mode: "request" | "response",
  depth = 0,
  stack = new Set<string>()
): unknown {
  if (depth > MAX_SCHEMA_DEPTH) return null;
  context.schemaNodes += 1;
  if (context.schemaNodes > MAX_SCHEMA_NODES) {
    throw new OpenApiImportError(
      `The specification exceeds the ${MAX_SCHEMA_NODES.toLocaleString()} schema-node limit.`,
      "limit-exceeded"
    );
  }
  const resolved = dereference(input, context, stack, "Schema");
  if (resolved.value === null) return null;
  const schema = record(resolved.value);
  if (!schema) return resolved.value ?? null;

  if ("example" in schema) return schema.example;
  if ("default" in schema) return schema.default;
  if ("const" in schema) return schema.const;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];

  const composition = (name: "oneOf" | "anyOf") => {
    const choices = Array.isArray(schema[name]) ? schema[name] : [];
    return choices.length > 0
      ? schemaExample(choices[0], context, mode, depth + 1, resolved.stack)
      : undefined;
  };
  const oneOf = composition("oneOf");
  if (oneOf !== undefined) return oneOf;
  const anyOf = composition("anyOf");
  if (anyOf !== undefined) return anyOf;

  if (Array.isArray(schema.allOf)) {
    const merged: JsonObject = {};
    for (const part of schema.allOf) {
      const example = schemaExample(
        part,
        context,
        mode,
        depth + 1,
        resolved.stack
      );
      if (record(example)) Object.assign(merged, example);
    }
    return merged;
  }

  const rawType = schema.type;
  const types = Array.isArray(rawType) ? strings(rawType) : [rawType];
  const type = types.find((candidate) => candidate !== "null");
  if (type === "string") {
    if (schema.format === "date-time") return "1970-01-01T00:00:00.000Z";
    if (schema.format === "date") return "1970-01-01";
    if (schema.format === "uuid") return "00000000-0000-0000-0000-000000000000";
    return "";
  }
  if (type === "integer" || type === "number") return 0;
  if (type === "boolean") return false;
  if (type === "array") {
    return [
      schemaExample(
        schema.items,
        context,
        mode,
        depth + 1,
        resolved.stack
      ),
    ];
  }

  const properties = record(schema.properties);
  if (type === "object" || properties) {
    const result: JsonObject = {};
    for (const [name, property] of Object.entries(properties ?? {})) {
      const propertyObject = record(property);
      if (mode === "request" && propertyObject?.readOnly === true) continue;
      if (mode === "response" && propertyObject?.writeOnly === true) continue;
      result[name] = schemaExample(
        property,
        context,
        mode,
        depth + 1,
        resolved.stack
      );
    }
    return result;
  }
  return null;
}

function templateText(value: unknown): string {
  return value === undefined ? "" : stringifyJsonLossless(value);
}

function parameterValue(parameter: JsonObject, context: ParseContext): string {
  const schema = record(parameter.schema) ?? parameter;
  const value =
    parameter.example ??
    schema.example ??
    schema.default ??
    (Array.isArray(schema.enum) ? schema.enum[0] : undefined);
  const generated =
    value ?? schemaExample(schema, context, "request", 0, new Set<string>());
  if (generated === null || generated === undefined) return "";
  if (typeof generated === "object") return templateText(generated);
  return String(generated);
}

function mergedParameters(
  pathItem: JsonObject,
  operation: JsonObject,
  context: ParseContext
): JsonObject[] {
  const merged = new Map<string, JsonObject>();
  for (const source of [pathItem.parameters, operation.parameters]) {
    if (!Array.isArray(source)) continue;
    for (const raw of source) {
      const resolved = dereference(raw, context, new Set(), "Parameter").value;
      const parameter = record(resolved);
      if (!parameter) continue;
      const name = typeof parameter.name === "string" ? parameter.name : "";
      const location = typeof parameter.in === "string" ? parameter.in : "";
      if (name && location) merged.set(`${location}:${name}`, parameter);
    }
  }
  return [...merged.values()];
}

function materializeServer(
  raw: unknown,
  warnings: string[],
  label: string
): string | undefined {
  const server = record(raw);
  if (!server || typeof server.url !== "string") return undefined;
  const variables = record(server.variables) ?? {};
  return server.url.replace(/\{([^{}]+)\}/g, (_match, name: string) => {
    const variable = record(variables[name]);
    if (variable && variable.default !== undefined) return String(variable.default);
    warnings.push(`${label}: server variable “${name}” has no default.`);
    return `{${name}}`;
  });
}

function serverUrls(raw: unknown, warnings: string[], label: string): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((server) => materializeServer(server, warnings, label))
    .filter((url): url is string => Boolean(url));
}

function chooseJsonMedia(content: unknown): [string, JsonObject] | undefined {
  const media = record(content);
  if (!media) return undefined;
  const entries = Object.entries(media).filter(([, value]) => record(value));
  const selected =
    entries.find(([type]) => type.toLowerCase() === "application/json") ??
    entries.find(([type]) => type.toLowerCase().includes("+json")) ??
    entries.find(([type]) => type.toLowerCase().includes("json"));
  return selected as [string, JsonObject] | undefined;
}

function requestBody(
  operation: JsonObject,
  parameters: JsonObject[],
  root: JsonObject,
  isSwagger2: boolean,
  context: ParseContext,
  warnings: string[]
) {
  if (isSwagger2) {
    const body = parameters.find((parameter) => parameter.in === "body");
    if (!body) {
      if (parameters.some((parameter) => parameter.in === "formData")) {
        warnings.push("Form-data request body was not imported.");
      }
      return { bodyTemplate: "" };
    }
    return {
      bodyTemplate: templateText(schemaExample(body.schema, context, "request")),
      requestContentType: strings(operation.consumes)[0] ?? strings(root.consumes)[0],
    };
  }

  const resolved = dereference(
    operation.requestBody,
    context,
    new Set(),
    "Request body"
  ).value;
  const body = record(resolved);
  if (!body) return { bodyTemplate: "" };
  const media = chooseJsonMedia(body.content);
  if (!media) {
    warnings.push("Non-JSON request body was not imported.");
    return { bodyTemplate: "" };
  }
  const [contentType, definition] = media;
  const example =
    definition.example ??
    firstExample(definition.examples) ??
    schemaExample(definition.schema, context, "request");
  return { bodyTemplate: templateText(example), requestContentType: contentType };
}

function responseDefinitions(
  operation: JsonObject,
  root: JsonObject,
  isSwagger2: boolean,
  context: ParseContext
) {
  const responses = record(operation.responses) ?? {};
  return Object.entries(responses).map(([status, raw]) => {
    const resolved = dereference(raw, context, new Set(), `Response ${status}`).value;
    const response = record(resolved) ?? {};
    if (isSwagger2) {
      const contentType = strings(operation.produces)[0] ?? strings(root.produces)[0];
      const exampleObject = record(response.examples);
      const example =
        (contentType && exampleObject?.[contentType]) ??
        schemaExample(response.schema, context, "response");
      return {
        status,
        description: typeof response.description === "string" ? response.description : "",
        contentType,
        example: example === undefined ? undefined : templateText(example),
      };
    }
    const media = chooseJsonMedia(response.content);
    const example = media
      ? media[1].example ??
        firstExample(media[1].examples) ??
        schemaExample(media[1].schema, context, "response")
      : undefined;
    return {
      status,
      description: typeof response.description === "string" ? response.description : "",
      contentType: media?.[0],
      example: example === undefined ? undefined : templateText(example),
    };
  });
}

function authHints(
  operation: JsonObject,
  root: JsonObject,
  isSwagger2: boolean,
  context: ParseContext,
  warnings: string[]
): ParsedAuthHint[] {
  const security = operation.security ?? root.security;
  if (!Array.isArray(security) || security.length === 0) return [];
  const definitions = isSwagger2
    ? record(root.securityDefinitions) ?? {}
    : record(record(root.components)?.securitySchemes) ?? {};
  const names = new Set<string>();
  for (const requirement of security) {
    for (const name of Object.keys(record(requirement) ?? {})) names.add(name);
  }
  const hints: ParsedAuthHint[] = [];
  for (const name of names) {
    const resolved = dereference(definitions[name], context, new Set(), `Security ${name}`).value;
    const scheme = record(resolved) ?? {};
    const type = typeof scheme.type === "string" ? scheme.type : "";
    const httpScheme = typeof scheme.scheme === "string" ? scheme.scheme.toLowerCase() : "";
    let kind: ParsedAuthHint["kind"] = "unknown";
    if (type === "apiKey") kind = "apiKey";
    else if (type === "basic" || httpScheme === "basic") kind = "basic";
    else if (httpScheme === "bearer") kind = "bearer";
    else if (type === "oauth2") kind = "oauth2";
    else if (type === "openIdConnect") kind = "openId";
    else if (type === "mutualTLS") kind = "mutualTLS";
    const location = ["header", "query", "cookie"].includes(String(scheme.in))
      ? (scheme.in as ParsedAuthHint["location"])
      : undefined;
    hints.push({
      name,
      kind,
      location,
      parameterName: typeof scheme.name === "string" ? scheme.name : undefined,
    });
    if (!["bearer", "apiKey"].includes(kind)) {
      warnings.push(`${name} uses unsupported ${kind} authentication.`);
    }
  }
  return hints;
}

function swaggerBaseUrls(root: JsonObject, warnings: string[]): string[] {
  if (typeof root.host !== "string") return [];
  const schemes = strings(root.schemes);
  if (schemes.length === 0) {
    schemes.push("https");
    warnings.push("Swagger 2.0 omitted schemes; HTTPS was assumed.");
  }
  const basePath = typeof root.basePath === "string" ? root.basePath : "";
  return schemes.map(
    (scheme) => `${scheme}://${root.host}${basePath}`.replace(/\/$/, "")
  );
}

export function parseOpenApiText(text: string): ParsedSpec {
  if (new TextEncoder().encode(text).byteLength > MAX_FILE_BYTES) {
    throw new OpenApiImportError("The specification is larger than 5 MB.", "limit-exceeded");
  }
  let raw: unknown;
  try {
    raw = parseJsonPreserving(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new OpenApiImportError("The file is not valid JSON.", "invalid-json");
  }
  const root = record(raw);
  if (!root) throw new OpenApiImportError("The specification is empty.", "empty-spec");
  const openapi = typeof root.openapi === "string" ? root.openapi : undefined;
  const swagger = root.swagger === "2.0" ? "2.0" : undefined;
  if (!openapi?.startsWith("3.") && !swagger) {
    throw new OpenApiImportError(
      "Only OpenAPI 3.x and Swagger 2.0 JSON files are supported.",
      "unsupported-version"
    );
  }

  const warnings: string[] = [];
  if (openapi && !/^3\.[01](?:\.|$)/.test(openapi)) {
    warnings.push(`OpenAPI ${openapi} is parsed using the supported 3.0/3.1 subset.`);
  }
  const context: ParseContext = { document: root, warnings, schemaNodes: 0 };
  const info = record(root.info) ?? {};
  const title = typeof info.title === "string" ? info.title : "Untitled API";
  const isSwagger2 = Boolean(swagger);
  const baseUrls = isSwagger2
    ? swaggerBaseUrls(root, warnings)
    : serverUrls(root.servers, warnings, "API");
  const paths = record(root.paths) ?? {};
  const operations: ParsedOperation[] = [];

  for (const [path, rawPathItem] of Object.entries(paths)) {
    const pathResolved = dereference(rawPathItem, context, new Set(), `Path ${path}`).value;
    const pathItem = record(pathResolved);
    if (!pathItem) continue;
    for (const [rawMethod, rawOperation] of Object.entries(pathItem)) {
      const method = rawMethod.toUpperCase();
      if (["HEAD", "OPTIONS", "GET", "POST", "PUT", "PATCH", "DELETE"].includes(method) === false) {
        if (["TRACE"].includes(method)) warnings.push(`${method} ${path} was skipped.`);
        continue;
      }
      if (!METHODS.has(method as HttpMethod)) continue;
      const operationResolved = dereference(
        rawOperation,
        context,
        new Set(),
        `${method} ${path}`
      ).value;
      const operation = record(operationResolved);
      if (!operation) continue;
      if (operations.length >= MAX_OPERATIONS) {
        throw new OpenApiImportError(
          `The specification exceeds the ${MAX_OPERATIONS.toLocaleString()} operation limit.`,
          "limit-exceeded"
        );
      }

      const operationWarnings: string[] = [];
      const parameters = mergedParameters(pathItem, operation, context);
      const pathParams: Record<string, string> = {};
      const queryParams: ParsedOperation["queryParams"] = [];
      const headers: Record<string, string> = {};
      for (const parameter of parameters) {
        const name = String(parameter.name ?? "");
        if (!name) continue;
        const value = parameterValue(parameter, context);
        if (parameter.in === "path") pathParams[name] = value;
        else if (parameter.in === "query") {
          const serialization = querySerialization(parameter, isSwagger2, name);
          if (serialization.warning) operationWarnings.push(serialization.warning);
          queryParams.push({
            name,
            value,
            required: parameter.required === true,
            enabled: parameter.required === true || value !== "",
            style: serialization.style,
            explode: serialization.explode,
          });
        } else if (parameter.in === "header") {
          const lower = name.toLowerCase();
          if (
            lower === "authorization" ||
            lower === "content-type" ||
            lower === "accept" ||
            lower.startsWith("x-")
          ) {
            headers[name] = value;
          } else {
            operationWarnings.push(`Header parameter “${name}” is not allowed by the proxy.`);
          }
        } else if (parameter.in === "cookie") {
          operationWarnings.push(`Cookie parameter “${name}” was skipped.`);
        }
      }

      const body = ["GET", "HEAD", "OPTIONS"].includes(method)
        ? { bodyTemplate: "" }
        : requestBody(
            operation,
            parameters,
            root,
            isSwagger2,
            context,
            operationWarnings
          );
      const auth = authHints(
        operation,
        root,
        isSwagger2,
        context,
        operationWarnings
      );
      for (const hint of auth) {
        if (hint.kind === "apiKey" && hint.parameterName) {
          if (hint.location === "header" && !(hint.parameterName in headers)) {
            headers[hint.parameterName] = "";
          } else if (hint.location === "query") {
            queryParams.push({
              name: hint.parameterName,
              value: "",
              required: false,
              enabled: false,
            });
          }
        }
      }

      const operationServers = isSwagger2
        ? baseUrls
        : serverUrls(operation.servers, operationWarnings, `${method} ${path}`);
      const pathServers = isSwagger2
        ? []
        : serverUrls(pathItem.servers, operationWarnings, `Path ${path}`);
      const summary =
        (typeof operation.summary === "string" && operation.summary) ||
        (typeof operation.operationId === "string" && operation.operationId) ||
        `${method} ${path}`;
      operations.push({
        key: `${method} ${path}`,
        method: method as HttpMethod,
        path,
        operationId:
          typeof operation.operationId === "string" ? operation.operationId : undefined,
        summary,
        tag: strings(operation.tags)[0] ?? "default",
        serverUrls:
          operationServers.length > 0
            ? operationServers
            : pathServers.length > 0
              ? pathServers
              : baseUrls,
        ...body,
        pathParams,
        queryParams,
        headers,
        responses: responseDefinitions(operation, root, isSwagger2, context),
        auth,
        warnings: operationWarnings,
      });
    }
  }

  if (operations.length === 0) {
    throw new OpenApiImportError("No supported operations were found.", "empty-spec");
  }
  const explicitSourceId =
    (typeof root["x-contract-tester-source-id"] === "string" &&
      root["x-contract-tester-source-id"]) ||
    (typeof info["x-contract-tester-source-id"] === "string" &&
      info["x-contract-tester-source-id"]);
  if (!explicitSourceId && baseUrls.length === 0) {
    warnings.push(
      "No server URL or x-contract-tester-source-id was found; re-import identity uses the API title."
    );
  }
  const sourceIdentity = explicitSourceId
    ? `explicit:${explicitSourceId}`
    : stableJson({
        title: title.trim().toLowerCase(),
        servers: [...baseUrls].sort(),
      });
  return {
    sourceId: stableHash(`openapi:${sourceIdentity}`),
    sourceHash: stableHash(text),
    title,
    version: openapi ?? swagger!,
    baseUrls: [...new Set(baseUrls)],
    operations,
    warnings: [...new Set(warnings)],
  };
}
