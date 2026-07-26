import type { EndpointConfig } from "../endpoints/types";
import type { RequestMutation, TestRequestRecord } from "./types";
import { deriveMutationValue, schemaObject, type SchemaObject } from "./request-mutation-values";

type BodyMutation = RequestMutation & { target: { location: "body"; path: Array<string | number> } };

function schemaAtPath(endpoint: EndpointConfig, path: readonly (string | number)[]): SchemaObject | undefined {
  let schema = schemaObject(endpoint.requestBodyDefinition?.schema);
  if (!schema) return undefined;
  for (const segment of path) {
    if (schema.oneOf || schema.anyOf || schema.allOf) return undefined;
    if (typeof segment === "number") schema = schemaObject(schema.items);
    else schema = schemaObject(schemaObject(schema.properties)?.[segment]);
    if (!schema) return undefined;
  }
  return schema;
}

function bodyAtPath(
  root: unknown,
  path: readonly (string | number)[]
): { found: true; value: unknown; parent?: Record<string | number, unknown> | unknown[]; key?: string | number } | { found: false } {
  if (path.length === 0) return { found: true, value: root };
  let value = root;
  for (let index = 0; index < path.length; index += 1) {
    const segment = path[index];
    if (typeof value !== "object" || value === null ||
        !Object.prototype.hasOwnProperty.call(value, segment)) return { found: false };
    const parent = value as Record<string | number, unknown> | unknown[];
    value = (parent as Record<string | number, unknown>)[segment];
    if (index === path.length - 1) return { found: true, value, parent, key: segment };
  }
  return { found: false };
}

function writeBody(request: TestRequestRecord, body: unknown): void {
  request.body = JSON.stringify(body);
}

export function applyBodyMutation(
  request: TestRequestRecord,
  endpoint: EndpointConfig,
  mutation: BodyMutation
): string | undefined {
  if (request.body === undefined || request.body === "") return "the resolved request has no body";
  let body: unknown;
  try {
    body = JSON.parse(request.body);
  } catch {
    return "request body is malformed JSON";
  }
  const schema = schemaAtPath(endpoint, mutation.target.path);
  if (!schema) return "body target is not described by the endpoint schema";
  const target = bodyAtPath(body, mutation.target.path);
  if (!target.found) return "body target is stale or missing";

  if (mutation.kind === "remove") {
    if (mutation.target.path.length === 0) request.body = undefined;
    else if (Array.isArray(target.parent) && typeof target.key === "number") target.parent.splice(target.key, 1);
    else delete (target.parent as Record<string | number, unknown>)[target.key!];
    if (mutation.target.path.length > 0) writeBody(request, body);
    return undefined;
  }
  if (mutation.kind === "duplicate-array") {
    if (schema.uniqueItems !== true) return "duplicate-array requires uniqueItems: true schema metadata";
    if (!Array.isArray(target.value) || target.value.length === 0) return "duplicate-array requires a non-empty array target";
    if (target.value.length >= 10_000) return "array target exceeds the item limit";
    target.value.push(structuredClone(target.value[0]));
    writeBody(request, body);
    return undefined;
  }
  if (mutation.kind === "additional-property") {
    if (schema.additionalProperties !== false) return "additional-property requires additionalProperties: false schema metadata";
    if (typeof target.value !== "object" || target.value === null || Array.isArray(target.value)) {
      return "additional-property requires an object target";
    }
    const declaredProperties = schemaObject(schema.properties);
    if (declaredProperties && Object.prototype.hasOwnProperty.call(declaredProperties, mutation.property)) {
      return "additional-property must name a property not declared by the schema";
    }
    if (Object.prototype.hasOwnProperty.call(target.value, mutation.property)) {
      return "the additional property already exists";
    }
    (target.value as Record<string, unknown>)[mutation.property] = structuredClone(mutation.value);
    writeBody(request, body);
    return undefined;
  }
  const derived = deriveMutationValue(mutation, schema);
  if (!derived.ok) return derived.reason;
  if (mutation.target.path.length === 0) body = derived.value;
  else (target.parent as Record<string | number, unknown>)[target.key!] = derived.value;
  writeBody(request, body);
  return undefined;
}
