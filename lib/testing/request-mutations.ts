import type { EndpointConfig, EndpointParameterDefinition } from "../endpoints/types";
import { parse as parseCookies } from "cookie";
import {
  isCredentialBodyKey,
  isCredentialCookieName,
  isCredentialHeaderName,
  isCredentialQueryName,
} from "./credential-policy";
import { applyBodyMutation } from "./request-mutation-body";
import { applyNamedMutation, applyRequestProbe } from "./request-mutation-wire";
import { REQUEST_MUTATION_LIMITS, utf8Bytes } from "./request-mutation-limits";
import { normalizeRequestMutationPlan } from "./request-mutation-normalization";
import type { RequestMutation, RequestMutationPlan, TestRequestRecord } from "./types";

export type StructuralRequestMaterializationInput = {
  request: TestRequestRecord;
  endpoint: EndpointConfig;
  auth?: {
    headerNames?: readonly string[];
    queryNames?: readonly string[];
    cookieNames?: readonly string[];
  };
  secretValues?: readonly string[];
};

export type StructuralRequestMutationResult =
  | {
      supported: true;
      request: TestRequestRecord;
      appliedMutationIds: string[];
    }
  | {
      supported: false;
      reason: string;
      mutationId?: string;
    };

function unsupported(mutation: RequestMutation, detail: string): StructuralRequestMutationResult {
  return {
    supported: false,
    mutationId: mutation.id,
    reason: `Mutation ${mutation.id} is unsupported: ${detail}`,
  };
}

function parameter(
  endpoint: EndpointConfig,
  location: EndpointParameterDefinition["location"],
  name: string
): EndpointParameterDefinition | undefined {
  return endpoint.parameterDefinitions?.find((item) =>
    item.location === location && (location === "header"
      ? item.name.toLowerCase() === name.toLowerCase()
      : item.name === name)
  );
}

function isCredentialTarget(
  mutation: RequestMutation,
  input: StructuralRequestMaterializationInput,
  request: TestRequestRecord
): boolean {
  const target = mutation.target;
  if ("name" in target && isCredentialBodyKey(target.name)) return true;
  if (target.location === "header") {
    if (isCredentialHeaderName(target.name) ||
        (input.auth?.headerNames ?? []).some((name) => name.toLowerCase() === target.name.toLowerCase())) return true;
  }
  if (target.location === "query") {
    if (isCredentialQueryName(target.name) ||
        (input.auth?.queryNames ?? []).some((name) => name.toLowerCase() === target.name.toLowerCase())) return true;
  }
  if (target.location === "cookie") {
    if ((input.auth?.cookieNames ?? []).some((name) => name.toLowerCase() === target.name.toLowerCase()) ||
        isCredentialCookieName(target.name)) return true;
  }
  if (target.location === "body" && (target.path.some((segment) =>
    typeof segment === "string" && isCredentialBodyKey(segment)
  ) || (mutation.kind === "additional-property" && isCredentialBodyKey(mutation.property)))) return true;
  const currentValue = targetCurrentValue(request, input.endpoint, mutation);
  return currentValue !== undefined && containsConfiguredSecret(currentValue, input.secretValues ?? []);
}

function containsConfiguredSecret(value: unknown, secrets: readonly string[]): boolean {
  let serialized: string;
  try {
    serialized = typeof value === "string" ? value : JSON.stringify(value);
  } catch {
    return true;
  }
  return secrets.some((secret) => {
    if (secret.length === 0) return false;
    const encoded = encodeURIComponent(secret);
    const formEncoded = new URLSearchParams({ value: secret }).toString().slice("value=".length);
    let decoded = serialized;
    try { decoded = decodeURIComponent(serialized); } catch { /* malformed encoding stays literal */ }
    return serialized.includes(secret) || serialized.includes(encoded) ||
      serialized.includes(formEncoded) || decoded.includes(secret);
  });
}

function bodyValue(body: string | undefined, path: readonly (string | number)[]): unknown {
  if (body === undefined) return undefined;
  let value: unknown;
  try { value = JSON.parse(body); } catch { return undefined; }
  for (const segment of path) {
    if (typeof value !== "object" || value === null ||
        !Object.prototype.hasOwnProperty.call(value, segment)) return undefined;
    value = (value as Record<string | number, unknown>)[segment];
  }
  return value;
}

function pathValue(requestUrl: string, endpointUrl: string, name: string): string | undefined {
  try {
    const actual = new URL(requestUrl, "https://mutation.invalid").pathname.split("/").filter(Boolean).map(decodeURIComponent);
    const template = new URL(endpointUrl, "https://mutation.invalid").pathname.split("/").filter(Boolean).map(decodeURIComponent);
    const index = template.indexOf(`{${name}}`);
    const offset = actual.length - template.length;
    return index < 0 || offset < 0 ? undefined : actual[offset + index];
  } catch { return undefined; }
}

function targetCurrentValue(
  request: TestRequestRecord,
  endpoint: EndpointConfig,
  mutation: RequestMutation
): unknown {
  const target = mutation.target;
  if (target.location === "body") {
    if (mutation.kind === "additional-property") return undefined;
    return bodyValue(request.body, target.path);
  }
  if (target.location === "header") {
    const key = Object.keys(request.headers).find((item) => item.toLowerCase() === target.name.toLowerCase());
    return key ? request.headers[key] : undefined;
  }
  if (target.location === "cookie") {
    const key = Object.keys(request.headers).find((item) => item.toLowerCase() === "cookie");
    return key ? parseCookies(request.headers[key])[target.name] : undefined;
  }
  if (target.location === "query") {
    try {
      const values = new URL(request.url, "https://mutation.invalid").searchParams.getAll(target.name);
      return target.occurrence === undefined ? values : values[target.occurrence];
    } catch { return undefined; }
  }
  if (target.location === "path") return pathValue(request.url, endpoint.url, target.name);
  return undefined;
}

function containsSecret(mutation: RequestMutation, secrets: readonly string[]): boolean {
  return "value" in mutation && containsConfiguredSecret(mutation.value, secrets);
}

function enforceOutputLimits(request: TestRequestRecord): string | undefined {
  if (utf8Bytes(request.url) > REQUEST_MUTATION_LIMITS.maxUrlBytes) return "the mutated URL exceeds the byte limit";
  if (Object.keys(request.headers).length > REQUEST_MUTATION_LIMITS.maxHeaderCount) return "the mutated headers exceed the count limit";
  if (Object.values(request.headers).some((value) => utf8Bytes(value) > REQUEST_MUTATION_LIMITS.maxHeaderValueBytes)) {
    return "a mutated header exceeds the byte limit";
  }
  if (request.body !== undefined && utf8Bytes(request.body) > REQUEST_MUTATION_LIMITS.maxBodyBytes) {
    return "the mutated body exceeds the byte limit";
  }
  return undefined;
}

function validResolvedRequest(value: TestRequestRecord): boolean {
  return typeof value.method === "string" && typeof value.url === "string" &&
    typeof value.headers === "object" && value.headers !== null && !Array.isArray(value.headers) &&
    Object.entries(value.headers).every(([name, header]) => name.length > 0 && typeof header === "string") &&
    (value.body === undefined || typeof value.body === "string");
}

function requestFingerprint(request: TestRequestRecord): string {
  return JSON.stringify([request.method, request.url, request.headers, request.body]);
}

function applyMutation(
  request: TestRequestRecord,
  mutation: RequestMutation,
  input: StructuralRequestMaterializationInput,
  policy: RequestMutationPlan["safePolicy"]
): string | undefined {
  const target = mutation.target;
  if (isCredentialTarget(mutation, input, request)) return "credential targets cannot be mutated";
  if (containsSecret(mutation, input.secretValues ?? [])) return "mutation values cannot contain configured secrets";
  if (target.location === "query") {
    const definition = parameter(input.endpoint, "query", target.name);
    if (!definition) return "the query target is not described by the endpoint";
    return applyNamedMutation(request, input.endpoint, definition, mutation as never);
  }
  if (target.location === "body") {
    return applyBodyMutation(request, input.endpoint, mutation as RequestMutation & {
      target: { location: "body"; path: Array<string | number> };
    });
  }
  if (target.location === "header" || target.location === "cookie" || target.location === "path") {
    const definition = parameter(input.endpoint, target.location, target.name);
    if (!definition) return `the ${target.location} target is not described by the endpoint`;
    return applyNamedMutation(request, input.endpoint, definition, mutation as never);
  }
  if (target.location === "method" || target.location === "content-type") {
    return applyRequestProbe(request, input.endpoint, mutation, policy);
  }
  return `mutation kind ${mutation.kind} is not supported for ${target.location}`;
}

export function materializeRequestMutations(
  input: StructuralRequestMaterializationInput,
  rawPlan: RequestMutationPlan | unknown
): StructuralRequestMutationResult {
  const normalized = normalizeRequestMutationPlan(rawPlan);
  if (!normalized.ok) return { supported: false, reason: `Mutation plan is invalid: ${normalized.reason}` };
  let request: TestRequestRecord;
  try {
    request = structuredClone(input.request);
  } catch {
    return { supported: false, reason: "Resolved request could not be cloned safely" };
  }
  if (!validResolvedRequest(request)) {
    return { supported: false, reason: "Resolved request has malformed runtime fields" };
  }
  const initialLimit = enforceOutputLimits(request);
  if (initialLimit) {
    return { supported: false, reason: `Resolved request is unsupported: ${initialLimit.replace("mutated", "resolved")}` };
  }
  if ((input.endpoint.parameterDefinitions?.length ?? 0) > 1_000) {
    return { supported: false, reason: "Endpoint descriptor exceeds the input-definition limit" };
  }
  const appliedMutationIds: string[] = [];
  for (const mutation of normalized.plan.mutations) {
    const before = requestFingerprint(request);
    let error: string | undefined;
    try {
      error = applyMutation(request, mutation, input, normalized.plan.safePolicy);
    } catch {
      error = "mutation could not be applied safely";
    }
    if (error) return unsupported(mutation, error);
    if (requestFingerprint(request) === before) return unsupported(mutation, "mutation produced no structural change");
    const limit = enforceOutputLimits(request);
    if (limit) return unsupported(mutation, limit);
    appliedMutationIds.push(mutation.id);
  }
  return { supported: true, request, appliedMutationIds };
}
