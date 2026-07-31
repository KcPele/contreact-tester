import type { EndpointConfig } from "@/lib/endpoints/types";
import { compareCodeUnits } from "./deterministic-order";
import {
  isCredentialBodyKey,
  isCredentialHeaderName,
  isCredentialQueryName,
} from "./credential-policy";
import type { JsonValue, TestCaseRunResult, TestRequestRecord } from "./types";

/**
 * Minimise a failing request before reporting it.
 *
 * A generated case fails with everything it happened to send: forty body
 * fields, six query parameters, a header nobody looked at. That is noise, and
 * the first thing a human does with it is start deleting things by hand. This
 * does that deletion mechanically and keeps only what the failure needs, so the
 * report is a bug report rather than a transcript.
 *
 * The safety property is the failure **signature**: a reduction is kept only
 * when the request still fails the same way. Without that check, shrinking
 * happily reduces a 422 into a 404 and reports a different bug.
 */

export type ShrinkReductionKind = "remove-query" | "remove-header" | "remove-body-field" | "simplify-value";

export type ShrinkReduction = {
  id: string;
  kind: ShrinkReductionKind;
  /** Human-readable target, e.g. `body.customer.address.line2`. */
  target: string;
  description: string;
};

type ReductionOperation = ShrinkReduction &
  (
    | { location: "query"; name: string }
    | { location: "header"; name: string }
    | { location: "body"; path: Array<string | number>; replacement?: JsonValue }
  );

export type FailureSignature = {
  status?: number;
  errorCode?: string;
  failedAssertionIds: string[];
};

export type ShrinkVerifier = (
  request: TestRequestRecord
) => Promise<FailureSignature | undefined>;

export type ShrinkOptions = {
  /** Maximum verification requests. Shrinking must never cost more than the run. */
  budget?: number;
  endpoint?: EndpointConfig;
};

export type ShrinkResult = {
  schemaVersion: 1;
  testCaseId: string;
  testCaseName: string;
  /** Reductions that held the failure. */
  applied: ShrinkReduction[];
  /** Candidates that changed or cleared the failure and were reverted. */
  rejected: number;
  verifications: number;
  budgetExhausted: boolean;
  request: TestRequestRecord;
  signature: FailureSignature;
};

export const DEFAULT_SHRINK_BUDGET = 30;

/** Headers that carry the request's meaning; removing them tests a different request. */
const STRUCTURAL_HEADERS = new Set(["content-type", "content-length", "host", "accept"]);

/**
 * `cookie` is not in the credential header list because it is not always a
 * credential, but a session lives there often enough that removing it would
 * shrink an authorization failure into an authentication one.
 */
const PROTECTED_HEADERS = new Set(["cookie", "set-cookie"]);

export function failureSignature(result: TestCaseRunResult): FailureSignature | undefined {
  if (result.status !== "failed" && result.status !== "error") return undefined;
  return {
    ...(result.response ? { status: result.response.status } : {}),
    ...(result.errorCode ? { errorCode: result.errorCode } : {}),
    failedAssertionIds: result.assertionResults
      .filter((assertion) => !assertion.passed)
      .map((assertion) => assertion.assertionId)
      .sort(compareCodeUnits),
  };
}

export function signaturesMatch(left: FailureSignature, right: FailureSignature): boolean {
  return (
    left.status === right.status &&
    left.errorCode === right.errorCode &&
    left.failedAssertionIds.length === right.failedAssertionIds.length &&
    left.failedAssertionIds.every((id, index) => id === right.failedAssertionIds[index])
  );
}

function parseUrl(url: string): { parsed: URL; absolute: boolean } | undefined {
  try {
    return {
      parsed: new URL(url, "https://shrink.invalid"),
      absolute: /^[a-z][a-z\d+.-]*:/i.test(url),
    };
  } catch {
    return undefined;
  }
}

function serializeUrl(parsed: URL, absolute: boolean): string {
  return absolute ? parsed.toString() : `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

function parseBody(request: TestRequestRecord): JsonValue | undefined {
  if (request.body === undefined || request.body.trim().length === 0) return undefined;
  try {
    return JSON.parse(request.body) as JsonValue;
  } catch {
    return undefined;
  }
}

function requiredNames(
  endpoint: EndpointConfig | undefined,
  location: "query" | "header"
): Set<string> {
  const names = (endpoint?.parameterDefinitions ?? [])
    .filter((parameter) => parameter.location === location && parameter.required)
    .map((parameter) => parameter.name.toLowerCase());
  return new Set(names);
}

/** Required body properties stay: removing one tests a different contract. */
function requiredBodyProperties(endpoint: EndpointConfig | undefined): Set<string> {
  const schema = endpoint?.requestBodyDefinition?.schema;
  if (schema === null || typeof schema !== "object" || Array.isArray(schema)) return new Set();
  const required = (schema as Record<string, unknown>).required;
  if (!Array.isArray(required)) return new Set();
  return new Set(required.filter((entry): entry is string => typeof entry === "string"));
}

function pathLabel(path: Array<string | number>): string {
  return path.map((segment) => String(segment)).join(".");
}

function simplerValue(value: JsonValue): JsonValue | undefined {
  if (typeof value === "string") return value.length > 0 ? "" : undefined;
  if (typeof value === "number") return value === 0 ? undefined : 0;
  if (typeof value === "boolean") return value ? false : undefined;
  if (Array.isArray(value)) return value.length > 0 ? [] : undefined;
  return undefined;
}

type CandidateContext = {
  operations: ReductionOperation[];
  requiredProperties: Set<string>;
  maxOperations: number;
};

function collectBodyOperations(
  value: JsonValue,
  path: Array<string | number>,
  depth: number,
  context: CandidateContext
): void {
  if (context.operations.length >= context.maxOperations || depth > 6) return;
  if (Array.isArray(value)) {
    // Trimming a list is one reduction, not one per element: an array that
    // matters usually matters at length zero or length one.
    for (const [index, item] of value.entries()) {
      collectBodyOperations(item, [...path, index], depth + 1, context);
      if (context.operations.length >= context.maxOperations) return;
    }
    return;
  }
  if (value === null || typeof value !== "object") return;
  for (const key of Object.keys(value).sort(compareCodeUnits)) {
    if (context.operations.length >= context.maxOperations) return;
    const child = (value as Record<string, JsonValue>)[key];
    const childPath = [...path, key];
    const label = `body.${pathLabel(childPath)}`;
    // Dropping a credential from the body shrinks the failure into an
    // authentication failure, which is a different bug than the one reported.
    if (isCredentialBodyKey(key)) continue;
    if (depth > 0 || !context.requiredProperties.has(key)) {
      context.operations.push({
        id: `remove:${label}`,
        kind: "remove-body-field",
        target: label,
        description: `Remove ${label}`,
        location: "body",
        path: childPath,
      });
    } else {
      const replacement = simplerValue(child);
      if (replacement !== undefined) {
        context.operations.push({
          id: `simplify:${label}`,
          kind: "simplify-value",
          target: label,
          description: `Replace ${label} with ${JSON.stringify(replacement)}`,
          location: "body",
          path: childPath,
          replacement,
        });
      }
    }
    collectBodyOperations(child, childPath, depth + 1, context);
  }
}

/**
 * Candidate reductions, in a fixed order so the same failure always shrinks to
 * the same minimal request. Query parameters go first because they are the
 * cheapest thing to be wrong about, headers last because they are the most
 * likely to matter.
 */
export function shrinkCandidates(
  request: TestRequestRecord,
  endpoint?: EndpointConfig,
  maxOperations = 60
): ShrinkReduction[] {
  return candidateOperations(request, endpoint, maxOperations);
}

function candidateOperations(
  request: TestRequestRecord,
  endpoint: EndpointConfig | undefined,
  maxOperations: number
): ReductionOperation[] {
  const operations: ReductionOperation[] = [];
  const url = parseUrl(request.url);
  if (url) {
    const requiredQuery = requiredNames(endpoint, "query");
    for (const name of [...new Set(url.parsed.searchParams.keys())].sort(compareCodeUnits)) {
      if (requiredQuery.has(name.toLowerCase())) continue;
      if (isCredentialQueryName(name.toLowerCase())) continue;
      operations.push({
        id: `remove:query.${name}`,
        kind: "remove-query",
        target: `query.${name}`,
        description: `Remove the ${name} query parameter`,
        location: "query",
        name,
      });
    }
  }

  const body = parseBody(request);
  if (body !== undefined) {
    collectBodyOperations(body, [], 0, {
      operations,
      requiredProperties: requiredBodyProperties(endpoint),
      maxOperations,
    });
  }

  const requiredHeaders = requiredNames(endpoint, "header");
  for (const name of Object.keys(request.headers).sort(compareCodeUnits)) {
    if (operations.length >= maxOperations) break;
    const normalized = name.toLowerCase();
    if (STRUCTURAL_HEADERS.has(normalized) || PROTECTED_HEADERS.has(normalized)) continue;
    if (requiredHeaders.has(normalized)) continue;
    // A credential is never removed: the run would fail on authentication and
    // the signature check would reject it anyway, at the cost of a request.
    if (isCredentialHeaderName(normalized)) continue;
    operations.push({
      id: `remove:header.${normalized}`,
      kind: "remove-header",
      target: `header.${name}`,
      description: `Remove the ${name} header`,
      location: "header",
      name,
    });
  }

  return operations.slice(0, maxOperations);
}

function removeAt(container: JsonValue, path: Array<string | number>): JsonValue {
  if (path.length === 0) return container;
  const [head, ...rest] = path;
  if (Array.isArray(container)) {
    if (typeof head !== "number" || head < 0 || head >= container.length) return container;
    const copy = [...container];
    if (rest.length === 0) copy.splice(head, 1);
    else copy[head] = removeAt(copy[head], rest);
    return copy;
  }
  if (container === null || typeof container !== "object") return container;
  if (typeof head !== "string") return container;
  const copy: Record<string, JsonValue> = { ...(container as Record<string, JsonValue>) };
  if (!Object.prototype.hasOwnProperty.call(copy, head)) return container;
  if (rest.length === 0) delete copy[head];
  else copy[head] = removeAt(copy[head], rest);
  return copy;
}

function replaceAt(
  container: JsonValue,
  path: Array<string | number>,
  replacement: JsonValue
): JsonValue {
  if (path.length === 0) return replacement;
  const [head, ...rest] = path;
  if (Array.isArray(container)) {
    if (typeof head !== "number" || head < 0 || head >= container.length) return container;
    const copy = [...container];
    copy[head] = replaceAt(copy[head], rest, replacement);
    return copy;
  }
  if (container === null || typeof container !== "object") return container;
  if (typeof head !== "string") return container;
  const source = container as Record<string, JsonValue>;
  if (!Object.prototype.hasOwnProperty.call(source, head)) return container;
  return { ...source, [head]: replaceAt(source[head], rest, replacement) };
}

function applyOperations(
  request: TestRequestRecord,
  operations: readonly ReductionOperation[]
): TestRequestRecord {
  let headers = { ...request.headers };
  let url = request.url;
  let body = parseBody(request);
  const parsed = parseUrl(request.url);

  for (const operation of operations) {
    if (operation.location === "header") {
      const key = Object.keys(headers).find(
        (entry) => entry.toLowerCase() === operation.name.toLowerCase()
      );
      if (key !== undefined) {
        const next = { ...headers };
        delete next[key];
        headers = next;
      }
    } else if (operation.location === "query" && parsed) {
      parsed.parsed.searchParams.delete(operation.name);
    } else if (operation.location === "body" && body !== undefined) {
      body =
        operation.replacement === undefined
          ? removeAt(body, operation.path)
          : replaceAt(body, operation.path, operation.replacement);
    }
  }

  if (parsed) url = serializeUrl(parsed.parsed, parsed.absolute);
  return {
    ...request,
    url,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

/**
 * Greedy maximisation with an all-at-once fast path.
 *
 * If every reduction can be applied together the answer costs one request,
 * which is the common case for a failure caused by one specific field. When it
 * cannot, each candidate is tried once against the reductions already accepted,
 * so the result is one-minimal: no single further reduction can be added.
 */
export async function shrinkFailingRequest(input: {
  result: TestCaseRunResult;
  request: TestRequestRecord;
  verify: ShrinkVerifier;
  options?: ShrinkOptions;
}): Promise<ShrinkResult | undefined> {
  const signature = failureSignature(input.result);
  if (!signature) return undefined;

  const budget = Math.max(1, input.options?.budget ?? DEFAULT_SHRINK_BUDGET);
  const candidates = candidateOperations(input.request, input.options?.endpoint, 60);
  let verifications = 0;
  let budgetExhausted = false;

  const reproduces = async (operations: readonly ReductionOperation[]): Promise<boolean> => {
    if (verifications >= budget) {
      budgetExhausted = true;
      return false;
    }
    verifications += 1;
    const observed = await input.verify(applyOperations(input.request, operations));
    return observed !== undefined && signaturesMatch(signature, observed);
  };

  let accepted: ReductionOperation[] = [];
  if (candidates.length > 0 && (await reproduces(candidates))) {
    accepted = candidates;
  } else {
    for (const candidate of candidates) {
      if (verifications >= budget) {
        budgetExhausted = true;
        break;
      }
      const attempt = [...accepted, candidate];
      if (await reproduces(attempt)) accepted = attempt;
    }
  }

  return {
    schemaVersion: 1,
    testCaseId: input.result.testCaseId,
    testCaseName: input.result.testCaseName,
    applied: accepted.map(({ id, kind, target, description }) => ({ id, kind, target, description })),
    rejected: candidates.length - accepted.length,
    verifications,
    budgetExhausted,
    request: applyOperations(input.request, accepted),
    signature,
  };
}

export function formatShrinkResults(results: readonly ShrinkResult[]): string[] {
  if (results.length === 0) return [];
  const lines = ["", "  Minimised failures"];
  for (const result of results) {
    lines.push(`    ${result.testCaseName}`);
    if (result.applied.length === 0) {
      lines.push("      Already minimal — every part of the request was needed.");
    } else {
      lines.push(
        `      Removed ${result.applied.length} of ${result.applied.length + result.rejected} candidate(s) in ${result.verifications} request(s):`
      );
      for (const reduction of result.applied) lines.push(`        ${reduction.description}`);
    }
    lines.push(`      ${result.request.method} ${result.request.url}`);
    if (result.request.body) lines.push(`      ${result.request.body}`);
    if (result.budgetExhausted) {
      lines.push("      Stopped at the shrink budget; a smaller repro may exist.");
    }
  }
  return lines;
}
