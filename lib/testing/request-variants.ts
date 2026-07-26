import type { EndpointConfig } from "../endpoints/types";
import type { RequestMutationPlan, RequestVariant, TestRequestRecord } from "./types";
import { materializeRequestMutations } from "./request-mutations";
import { parse, serialize } from "cookie";
import {
  isCredentialHeaderName,
  isCredentialQueryName,
} from "./credential-policy";
export {
  normalizeRequestMutationPlan,
} from "./request-mutation-normalization";
export {
  materializeRequestMutations,
  type StructuralRequestMaterializationInput,
  type StructuralRequestMutationResult,
} from "./request-mutations";

export type RequestSchemaType =
  | "string"
  | "number"
  | "integer"
  | "boolean"
  | "array"
  | "object";

type RequestInputBase = {
  name: string;
  required: boolean;
  schemaType?: RequestSchemaType;
};

export type RequestInputDescriptor = RequestInputBase &
  (
    | { location: "query" | "header" | "path" }
    | { location: "body"; path: readonly (string | number)[] }
  );

export type RequestVariantMaterializationInput = {
  request: TestRequestRecord;
  endpoint?: EndpointConfig;
  secretValues?: readonly string[];
  inputs?: readonly RequestInputDescriptor[];
  auth?: {
    headerNames?: readonly string[];
    queryNames?: readonly string[];
    cookieNames?: readonly string[];
  };
};

export type RequestVariantResult =
  | {
      supported: true;
      request: TestRequestRecord;
      selectedInput?: string;
    }
  | { supported: false; reason: string };

export class RequestMaterializationError extends Error {
  readonly name = "RequestMaterializationError";
}

const forbiddenPathSegments = new Set(["__proto__", "prototype", "constructor"]);
const locationOrder: Record<RequestInputDescriptor["location"], number> = {
  query: 0,
  header: 1,
  body: 2,
  path: 3,
};

function cloneRequest(request: TestRequestRecord): TestRequestRecord {
  return structuredClone(request);
}

function normalizeInput(
  input: TestRequestRecord | RequestVariantMaterializationInput
): RequestVariantMaterializationInput {
  return "request" in input ? input : { request: input };
}

function parseUrl(url: string): { parsed: URL; absolute: boolean } | undefined {
  try {
    return {
      parsed: new URL(url, "https://variant.invalid"),
      absolute: /^[a-z][a-z\d+.-]*:/i.test(url),
    };
  } catch {
    return undefined;
  }
}

function serializeUrl(parsed: URL, absolute: boolean): string {
  return absolute
    ? parsed.toString()
    : `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

function findHeaderKey(
  headers: Record<string, string>,
  name: string
): string | undefined {
  const normalized = name.toLowerCase();
  return Object.keys(headers).find((key) => key.toLowerCase() === normalized);
}

function withoutAuth(
  request: TestRequestRecord,
  input: RequestVariantMaterializationInput
): RequestVariantResult {
  let changed = false;
  const configuredHeaders = new Set(
    (input.auth?.headerNames ?? []).map((name) => name.toLowerCase())
  );
  for (const key of Object.keys(request.headers)) {
    const normalized = key.toLowerCase();
    if (isCredentialHeaderName(normalized) || configuredHeaders.has(normalized)) {
      delete request.headers[key];
      changed = true;
    }
  }

  const cookieKeys = Object.keys(request.headers).filter(
    (name) => name.toLowerCase() === "cookie"
  );
  const configuredCookies = new Set(
    (input.auth?.cookieNames ?? []).map((name) => name.toLowerCase())
  );
  if (cookieKeys.length > 0 && configuredCookies.size === 0) {
    return {
      supported: false,
      reason: "Authentication cookie names are not described",
    };
  }
  for (const cookieKey of cookieKeys) {
    const cookies = parse(request.headers[cookieKey]);
    const retained = Object.entries(cookies).filter(
      ([name]) => !configuredCookies.has(name.toLowerCase())
    );
    if (retained.length !== Object.keys(cookies).length) {
      if (retained.length === 0) delete request.headers[cookieKey];
      else {
        request.headers[cookieKey] = retained
          .map(([name, value]) => serialize(name, value ?? ""))
          .join("; ");
      }
      changed = true;
    }
  }

  const url = parseUrl(request.url);
  if (url) {
    const configuredQuery = new Set(
      (input.auth?.queryNames ?? []).map((name) => name.toLowerCase())
    );
    for (const name of [...url.parsed.searchParams.keys()]) {
      if (
        isCredentialQueryName(name) ||
        configuredQuery.has(name.toLowerCase())
      ) {
        url.parsed.searchParams.delete(name);
        changed = true;
      }
    }
    request.url = serializeUrl(url.parsed, url.absolute);
  }

  return changed
    ? { supported: true, request }
    : { supported: false, reason: "No authentication material was present" };
}

function sortedInputs(
  inputs: readonly RequestInputDescriptor[]
): RequestInputDescriptor[] {
  return [...inputs].sort(
    (left, right) =>
      locationOrder[left.location] - locationOrder[right.location] ||
      compareText(inputSortKey(left), inputSortKey(right))
  );
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function inputSortKey(input: RequestInputDescriptor): string {
  const path =
    input.location === "body"
      ? input.path
          .map((segment) => `${typeof segment === "number" ? "n" : "s"}:${segment}`)
          .join("/")
      : "";
  return [input.name, path, input.schemaType ?? "", String(input.required)].join("|");
}

function mutateBodyPath(
  request: TestRequestRecord,
  path: readonly (string | number)[],
  mutate: (
    parent: Record<string | number, unknown> | unknown[],
    key: string | number
  ) => void
): boolean {
  if (!request.body || path.length === 0) return false;
  if (
    path.some(
      (segment) =>
        typeof segment === "string" && forbiddenPathSegments.has(segment)
    )
  ) {
    return false;
  }
  try {
    const body: unknown = JSON.parse(request.body);
    let parent = body;
    for (const segment of path.slice(0, -1)) {
      if (typeof parent !== "object" || parent === null) return false;
      if (!Object.prototype.hasOwnProperty.call(parent, segment)) return false;
      parent = (parent as Record<string | number, unknown>)[segment];
    }
    if (typeof parent !== "object" || parent === null) return false;
    const last = path.at(-1);
    if (last === undefined || !Object.prototype.hasOwnProperty.call(parent, last)) {
      return false;
    }
    mutate(parent as Record<string | number, unknown> | unknown[], last);
    request.body = JSON.stringify(body);
    return true;
  } catch {
    return false;
  }
}

function mutateInput(
  request: TestRequestRecord,
  input: RequestInputDescriptor,
  mode: "remove" | "corrupt"
): boolean {
  if (input.location === "query") {
    const url = parseUrl(request.url);
    if (!url || !url.parsed.searchParams.has(input.name)) return false;
    if (mode === "remove") url.parsed.searchParams.delete(input.name);
    else {
      const invalid = invalidWireValue(input.schemaType);
      if (invalid === undefined) return false;
      url.parsed.searchParams.set(input.name, invalid);
    }
    request.url = serializeUrl(url.parsed, url.absolute);
    return true;
  }
  if (input.location === "header") {
    const key = findHeaderKey(request.headers, input.name);
    if (!key) return false;
    if (mode === "remove") delete request.headers[key];
    else {
      const invalid = invalidWireValue(input.schemaType);
      if (invalid === undefined) return false;
      request.headers[key] = invalid;
    }
    return true;
  }
  if (input.location === "body") {
    if (mode === "remove") {
      return mutateBodyPath(request, input.path, (parent, key) => {
        if (Array.isArray(parent) && typeof key === "number") parent.splice(key, 1);
        else delete (parent as Record<string | number, unknown>)[key];
      });
    }
    return corruptBodyPath(request, input.path, input.schemaType);
  }
  return false;
}

function invalidWireValue(type: RequestSchemaType | undefined): string | undefined {
  if (type === "integer") return "not-an-integer";
  if (type === "number") return "not-a-number";
  if (type === "boolean") return "not-a-boolean";
  if (type === "array") return "not-an-array";
  if (type === "object") return "not-an-object";
  return undefined;
}

function invalidBodyValue(type: RequestSchemaType | undefined): unknown {
  if (type === "string") return 123;
  if (type === "integer") return "not-an-integer";
  if (type === "number") return "not-a-number";
  if (type === "boolean") return "not-a-boolean";
  if (type === "array") return {};
  if (type === "object") return [];
  return undefined;
}

function corruptBodyPath(
  request: TestRequestRecord,
  path: readonly (string | number)[],
  type: RequestSchemaType | undefined
): boolean {
  const invalid = invalidBodyValue(type);
  return invalid === undefined
    ? false
    : mutateBodyPath(request, path, (parent, key) => {
        (parent as Record<string | number, unknown>)[key] = invalid;
      });
}

function materializeInputVariant(
  request: TestRequestRecord,
  inputs: readonly RequestInputDescriptor[],
  mode: "remove" | "corrupt"
): RequestVariantResult {
  for (const input of sortedInputs(inputs)) {
    if (mode === "remove" && !input.required) continue;
    if (mode === "corrupt" && input.schemaType === undefined) continue;
    if (mutateInput(request, input, mode)) {
      return {
        supported: true,
        request,
        selectedInput: `${input.location}:${input.name}`,
      };
    }
  }
  return {
    supported: false,
    reason:
      mode === "remove"
        ? "No representable required input"
        : "No representable typed input",
  };
}

export function materializeRequestVariant(
  rawInput: TestRequestRecord | RequestVariantMaterializationInput,
  variant: RequestVariant,
  mutationPlan?: RequestMutationPlan
): RequestVariantResult {
  const input = normalizeInput(rawInput);
  if (mutationPlan !== undefined) {
    if (variant !== "default") {
      return {
        supported: false,
        reason: "Structural mutation plans cannot be combined with a non-default legacy request variant",
      };
    }
    if (!input.endpoint) {
      return { supported: false, reason: "Structural mutation plans require an endpoint descriptor" };
    }
    return materializeRequestMutations({
      request: input.request,
      endpoint: input.endpoint,
      auth: input.auth,
      secretValues: input.secretValues,
    }, mutationPlan);
  }
  const request = cloneRequest(input.request);
  if (variant === "default") return { supported: true, request };
  if (variant === "without-auth") return withoutAuth(request, input);
  if (variant === "missing-required") {
    return materializeInputVariant(request, input.inputs ?? [], "remove");
  }
  return materializeInputVariant(request, input.inputs ?? [], "corrupt");
}
