import { parse, serialize } from "cookie";
import type { EndpointConfig, EndpointParameterDefinition } from "../endpoints/types";
import type { RequestMutation, RequestMutationPlan, TestRequestRecord } from "./types";
import { deriveMutationValue, schemaObject, type SchemaObject } from "./request-mutation-values";

type NamedMutation = RequestMutation & {
  target: { location: "path" | "query" | "header" | "cookie"; name: string; occurrence?: number };
};

type ParsedUrl = { parsed: URL; absolute: boolean };

function parseUrl(url: string): ParsedUrl | undefined {
  try {
    return { parsed: new URL(url, "https://mutation.invalid"), absolute: /^[a-z][a-z\d+.-]*:/i.test(url) };
  } catch {
    return undefined;
  }
}

function serializeUrl(url: ParsedUrl): string {
  return url.absolute ? url.parsed.toString() : `${url.parsed.pathname}${url.parsed.search}${url.parsed.hash}`;
}

function wireScalar(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean" || value === null) return String(value);
  return undefined;
}

function derivedWireValue(mutation: RequestMutation, schema: SchemaObject): { ok: true; values: string[] } | { ok: false; reason: string } {
  if (mutation.kind === "wrong-type") {
    const type = schema.type;
    if (type === "string") return { ok: false, reason: "wrong-type cannot be represented for a string wire target" };
    if (typeof type !== "string") return { ok: false, reason: "the wire target schema has no supported type" };
    const values: Record<string, string> = {
      integer: "not-an-integer", number: "not-a-number",
      boolean: "not-a-boolean", array: "not-an-array", object: "not-an-object",
    };
    return values[type]
      ? { ok: true, values: [values[type]] }
      : { ok: false, reason: "the wire target schema has no supported type" };
  }
  const derived = deriveMutationValue(mutation, schema);
  if (!derived.ok) return derived;
  if (Array.isArray(derived.value)) {
    const values = derived.value.map(wireScalar);
    return values.every((value) => value !== undefined)
      ? { ok: true, values: values as string[] }
      : { ok: false, reason: "structured query values must contain only scalars" };
  }
  const value = wireScalar(derived.value);
  return value === undefined
    ? { ok: false, reason: "wire targets require scalar mutation values" }
    : { ok: true, values: [value] };
}

function mutateQuery(
  request: TestRequestRecord,
  endpoint: EndpointConfig,
  mutation: NamedMutation,
  schema: SchemaObject
): string | undefined {
  const url = parseUrl(request.url);
  if (!url) return "request URL is malformed";
  const entries = [...url.parsed.searchParams.entries()];
  const indices = entries.flatMap(([name], index) => name === mutation.target.name ? [index] : []);
  if (indices.length === 0) return "the query target is stale or missing from the resolved request";
  const selected = mutation.target.occurrence === undefined
    ? indices
    : indices[mutation.target.occurrence] === undefined ? [] : [indices[mutation.target.occurrence]];
  if (selected.length === 0) return "the query occurrence is stale or missing from the resolved request";
  const query = endpoint.queryParams?.find((item) => item.name === mutation.target.name);
  const style = query?.style ?? "form";
  const explode = query?.explode ?? style === "form";
  const delimiter = style === "spaceDelimited" ? " " : style === "pipeDelimited" ? "|" : ",";
  if (mutation.kind === "remove") {
    const selectedSet = new Set(selected);
    url.parsed.search = new URLSearchParams(entries.filter((_, index) => !selectedSet.has(index))).toString();
  } else if (mutation.kind === "duplicate-array") {
    if (schema.uniqueItems !== true || schema.type !== "array") {
      return "duplicate-array requires an array schema with uniqueItems: true";
    }
    if (explode) {
      entries.splice(indices.at(-1)! + 1, 0, [mutation.target.name, entries[selected[0]][1]]);
    } else {
      const values = entries[selected[0]][1].split(delimiter);
      if (values.length === 0 || values[0] === "") return "duplicate-array requires a non-empty query array";
      entries[selected[0]][1] = [...values, values[0]].join(delimiter);
    }
    url.parsed.search = new URLSearchParams(entries).toString();
  } else {
    const derived = derivedWireValue(mutation, schema);
    if (!derived.ok) return derived.reason;
    if (schema.type === "array" && explode && derived.values.length === 0) {
      if (mutation.target.occurrence !== undefined) {
        return "an empty exploded array cannot target one query occurrence";
      }
      const selectedSet = new Set(selected);
      url.parsed.search = new URLSearchParams(
        entries.filter((_, index) => !selectedSet.has(index))
      ).toString();
      request.url = serializeUrl(url);
      return undefined;
    }
    const rawReplacement = derived.values.length === 0 ? [""] : derived.values;
    const replacement = schema.type === "array" && !explode
      ? [rawReplacement.join(delimiter)]
      : rawReplacement;
    if (mutation.target.occurrence !== undefined && replacement.length !== 1) {
      return "one query occurrence cannot be replaced with multiple values";
    }
    if (mutation.target.occurrence !== undefined || replacement.length === 1) {
      for (const index of selected) entries[index] = [mutation.target.name, replacement[0]];
    } else {
      const selectedSet = new Set(selected);
      const first = selected[0];
      const retained = entries.filter((_, index) => !selectedSet.has(index));
      retained.splice(first, 0, ...replacement.map((value) => [mutation.target.name, value] as [string, string]));
      entries.splice(0, entries.length, ...retained);
    }
    url.parsed.search = new URLSearchParams(entries).toString();
  }
  request.url = serializeUrl(url);
  return undefined;
}

function headerKey(headers: Record<string, string>, name: string): string | undefined {
  const target = name.toLowerCase();
  return Object.keys(headers).find((key) => key.toLowerCase() === target);
}

function mutateHeader(
  request: TestRequestRecord,
  mutation: NamedMutation,
  schema: SchemaObject
): string | undefined {
  const key = headerKey(request.headers, mutation.target.name);
  if (!key) return "the header target is stale or missing from the resolved request";
  if (mutation.kind === "remove") delete request.headers[key];
  else {
    const derived = derivedWireValue(mutation, schema);
    if (!derived.ok) return derived.reason;
    if (derived.values.length !== 1) return "header targets require one scalar value";
    if (/[\r\n]/.test(derived.values[0])) return "header mutation values must not contain line breaks";
    request.headers[key] = derived.values[0];
  }
  return undefined;
}

function mutateCookie(
  request: TestRequestRecord,
  mutation: NamedMutation,
  schema: SchemaObject
): string | undefined {
  const key = headerKey(request.headers, "cookie");
  if (!key) return "the cookie header is stale or missing from the resolved request";
  const cookies = parse(request.headers[key]);
  if (!Object.prototype.hasOwnProperty.call(cookies, mutation.target.name)) {
    return "the cookie target is stale or missing from the resolved request";
  }
  if (mutation.kind === "remove") delete cookies[mutation.target.name];
  else {
    const derived = derivedWireValue(mutation, schema);
    if (!derived.ok) return derived.reason;
    if (derived.values.length !== 1) return "cookie targets require one scalar value";
    if (/[\r\n]/.test(derived.values[0])) return "cookie mutation values must not contain line breaks";
    cookies[mutation.target.name] = derived.values[0];
  }
  const entries = Object.entries(cookies);
  if (entries.length === 0) delete request.headers[key];
  else request.headers[key] = entries.map(([name, value]) => serialize(name, value ?? "")).join("; ");
  return undefined;
}

function decodedSegments(pathname: string): string[] | undefined {
  try {
    return pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return undefined;
  }
}

function mutatePath(
  request: TestRequestRecord,
  endpoint: EndpointConfig,
  mutation: NamedMutation,
  schema: SchemaObject
): string | undefined {
  const actualUrl = parseUrl(request.url);
  const templateUrl = parseUrl(endpoint.url);
  if (!actualUrl || !templateUrl) return "request or endpoint URL is malformed";
  const actual = decodedSegments(actualUrl.parsed.pathname);
  const template = decodedSegments(templateUrl.parsed.pathname);
  if (!actual || !template) return "request or endpoint path encoding is malformed";
  const placeholder = `{${mutation.target.name}}`;
  const templateIndex = template.indexOf(placeholder);
  if (templateIndex < 0 || template.lastIndexOf(placeholder) !== templateIndex) {
    return "path target is not an exact endpoint template segment";
  }
  const offset = actual.length - template.length;
  if (offset < 0) return "resolved path does not match the endpoint template";
  const matches = template.every((segment, index) =>
    segment.startsWith("{") && segment.endsWith("}") || segment === actual[offset + index]
  );
  if (!matches) return "resolved path does not match the endpoint template";
  const index = offset + templateIndex;
  if (actual[index] === undefined) return "path target is stale or missing from the resolved request";
  if (mutation.kind === "remove") actual.splice(index, 1);
  else {
    const derived = derivedWireValue(mutation, schema);
    if (!derived.ok) return derived.reason;
    if (derived.values.length !== 1) return "path targets require one scalar value";
    actual[index] = derived.values[0];
  }
  actualUrl.parsed.pathname = `/${actual.map((segment) => encodeURIComponent(segment)).join("/")}`;
  request.url = serializeUrl(actualUrl);
  return undefined;
}

export function applyNamedMutation(
  request: TestRequestRecord,
  endpoint: EndpointConfig,
  definition: EndpointParameterDefinition,
  mutation: NamedMutation
): string | undefined {
  const schema = schemaObject(definition.schema);
  if (!schema) return `${mutation.target.location} target has no usable schema metadata`;
  if (mutation.target.location === "query") return mutateQuery(request, endpoint, mutation, schema);
  if (mutation.target.location === "header") return mutateHeader(request, mutation, schema);
  if (mutation.target.location === "cookie") return mutateCookie(request, mutation, schema);
  return mutatePath(request, endpoint, mutation, schema);
}

export function applyRequestProbe(
  request: TestRequestRecord,
  endpoint: EndpointConfig,
  mutation: RequestMutation,
  policy: RequestMutationPlan["safePolicy"]
): string | undefined {
  if (mutation.kind !== "set" || typeof mutation.value !== "string") {
    return "request probes require a string set value";
  }
  if (mutation.target.location === "method") {
    if (request.method.toUpperCase() !== endpoint.method) return "resolved method is stale relative to the endpoint descriptor";
    const method = mutation.value.toUpperCase();
    if (!policy?.methodProbe?.allowedMethods.includes(method as never)) {
      return `method ${method} is not allowed by the explicit safe policy`;
    }
    if (["GET", "HEAD", "OPTIONS"].includes(method) && request.body !== undefined) {
      return `method ${method} requires an explicit earlier mutation that removes the request body`;
    }
    request.method = method;
    return undefined;
  }
  const value = mutation.value.toLowerCase();
  if (!/^[^\s/;]+\/[^\s;]+$/.test(mutation.value)) return "content type is malformed";
  if (!policy?.contentTypeProbe?.allowedMediaTypes.some((item) => item.toLowerCase() === value)) {
    return `content type ${mutation.value} is not allowed by the explicit safe policy`;
  }
  const key = headerKey(request.headers, "content-type");
  if (!key) return "the content-type target is stale or missing from the resolved request";
  const described = endpoint.requestContentType ?? endpoint.requestBodyDefinition?.contentType ??
    Object.entries(endpoint.headers ?? {}).find(([name]) => name.toLowerCase() === "content-type")?.[1];
  if (!described) return "content type is not described by the endpoint";
  request.headers[key] = mutation.value;
  return undefined;
}
