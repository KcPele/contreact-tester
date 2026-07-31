import { stableHash } from "@/lib/swagger/hash";
import { normalizeAssertion } from "./assertion-normalization";
import { canonicalStringify } from "./project-manifest/canonical";
import { compareCodeUnits } from "./deterministic-order";
import type { CoverageDimension } from "./coverage-taxonomy";
import type {
  AnyApiAssertion,
  DeclarativeApiAssertion,
  JsonValue,
  TestResponseRecord,
} from "./types";

/**
 * Assertions proposed from a response that was actually observed.
 *
 * Authoring by hand means typing a path, remembering the kind, and copying a
 * value out of a viewer — three chances to assert the wrong thing. Reading the
 * response instead gives the exact path and the exact value, and lets each
 * proposal say which coverage dimension it would close, so the list is ordered
 * by what is missing rather than by what is easy.
 *
 * A value that will differ on the next run is proposed as a **type**, never as
 * an equality. A suggestion that goes red tomorrow teaches people to ignore
 * suggestions.
 */

export type AssertionSuggestion = {
  id: string;
  assertion: DeclarativeApiAssertion;
  /** Why this is worth asserting, in one sentence. */
  reason: string;
  /** Coverage dimension the suggestion would credit, when it credits one. */
  dimension?: CoverageDimension;
  /** True when an equivalent assertion is already on the case. */
  alreadyPresent: boolean;
};

export type SuggestAssertionsInput = {
  response: TestResponseRecord;
  existing?: readonly AnyApiAssertion[];
  /** Maximum body-derived suggestions, so a large payload stays reviewable. */
  maxBodySuggestions?: number;
  /** Suffix that keeps ids unique per case when several cases share a response. */
  seed?: string;
};

const DEFAULT_MAX_BODY_SUGGESTIONS = 25;

/** Headers worth asserting; everything else is transport noise. */
const NOTABLE_HEADERS = [
  "cache-control",
  "etag",
  "location",
  "x-ratelimit-limit",
  "x-request-id",
];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OPAQUE_ID = /^[A-Za-z0-9_-]{16,}$/;

function headerValue(headers: Record<string, string>, name: string): string | undefined {
  const target = name.toLowerCase();
  const key = Object.keys(headers).find((entry) => entry.toLowerCase() === target);
  return key === undefined ? undefined : headers[key];
}

/**
 * Values that change between runs. Asserting equality on one produces a test
 * that fails for a reason no one changed.
 */
function isVolatile(value: JsonValue): boolean {
  if (typeof value !== "string") return false;
  return ISO_DATE.test(value) || UUID.test(value) || OPAQUE_ID.test(value) || value.length > 64;
}

function valueTypeOf(value: JsonValue): "array" | "boolean" | "integer" | "null" | "number" | "object" | "string" {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  if (typeof value === "object") return "object";
  return typeof value as "boolean" | "string";
}

/** A comparable form of an assertion, so a duplicate is detected by meaning. */
function fingerprint(assertion: AnyApiAssertion): string | undefined {
  const normalized = normalizeAssertion(assertion);
  if (!normalized.ok) return undefined;
  return `${normalized.assertion.kind}:${canonicalStringify(normalized.assertion.config as JsonValue)}`;
}

/**
 * A budget with headroom, rounded to something a human would have typed.
 * Asserting the exact observed duration guarantees a flake on the next run.
 */
export function latencyBudgetFor(durationMs: number): number {
  const withHeadroom = Math.max(durationMs * 2, durationMs + 250);
  const step = withHeadroom <= 1_000 ? 100 : withHeadroom <= 10_000 ? 500 : 1_000;
  return Math.max(step, Math.ceil(withHeadroom / step) * step);
}

type Candidate = {
  kind: DeclarativeApiAssertion["kind"];
  label: string;
  config: unknown;
  reason: string;
  dimension?: CoverageDimension;
};

function leafCandidates(
  value: JsonValue,
  path: string,
  depth: number,
  collected: Candidate[],
  limit: number
): void {
  if (collected.length >= limit || depth > 5) return;

  if (Array.isArray(value)) {
    collected.push({
      kind: "array-length",
      label: `${path || "body"} has at least ${Math.min(value.length, 1)} item`,
      config: { path: path || "$", min: value.length > 0 ? 1 : 0 },
      reason: `The response returned an array of ${value.length} item(s).`,
      dimension: "schema",
    });
    if (value.length > 0) leafCandidates(value[0], `${path || "$"}.0`, depth + 1, collected, limit);
    return;
  }

  if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value).sort(compareCodeUnits)) {
      if (collected.length >= limit) return;
      leafCandidates(
        (value as Record<string, JsonValue>)[key],
        path.length === 0 ? key : `${path}.${key}`,
        depth + 1,
        collected,
        limit
      );
    }
    return;
  }

  if (path.length === 0) return;

  if (typeof value === "string" && ISO_DATE.test(value)) {
    collected.push({
      kind: "date-valid",
      label: `${path} is a valid date`,
      config: { path },
      reason: "The value looks like a timestamp, which is worth validating rather than pinning.",
      dimension: "schema",
    });
    return;
  }

  if (isVolatile(value)) {
    collected.push({
      kind: "body-path-type",
      label: `${path} is a ${valueTypeOf(value)}`,
      config: { path, valueType: valueTypeOf(value) },
      reason: "The value changes between runs, so its type is the stable thing to assert.",
      dimension: "schema",
    });
    return;
  }

  collected.push({
    kind: "body-path-equals",
    label: `${path} is ${JSON.stringify(value)}`,
    config: { path, value },
    reason: "The value looks stable, so asserting it checks data and not just shape.",
    dimension: "dataIntegrity",
  });
}

function buildCandidates(input: SuggestAssertionsInput): Candidate[] {
  const { response } = input;
  const candidates: Candidate[] = [
    {
      kind: "status-equals",
      label: `Status is ${response.status}`,
      config: { status: response.status },
      reason: "The observed status, so a change of contract fails loudly.",
      dimension: "routing",
    },
  ];

  const contentType = headerValue(response.headers, "content-type")?.split(";")[0]?.trim();
  if (contentType) {
    candidates.push({
      kind: "content-type",
      label: `Content type is ${contentType}`,
      config: { mediaType: contentType },
      reason: "A response that silently changes media type breaks every consumer parsing it.",
      dimension: "headers",
    });
  }

  for (const name of NOTABLE_HEADERS) {
    const value = headerValue(response.headers, name);
    if (value === undefined) continue;
    candidates.push({
      kind: "header-exists",
      label: `${name} is present`,
      config: { name },
      reason: `The response sent ${name}, which consumers may depend on.`,
      dimension: "headers",
    });
  }

  candidates.push({
    kind: "response-time-under",
    label: `Responds under ${latencyBudgetFor(response.durationMs)}ms`,
    config: { maxMs: latencyBudgetFor(response.durationMs) },
    reason: `Observed ${response.durationMs}ms; the budget carries headroom so it is not a flake.`,
    dimension: "performance",
  });

  const bodyLimit = input.maxBodySuggestions ?? DEFAULT_MAX_BODY_SUGGESTIONS;
  const body = response.body;
  if (body !== undefined && bodyLimit > 0) {
    leafCandidates(body as JsonValue, "", 0, candidates, candidates.length + bodyLimit);
  }
  return candidates;
}

export function suggestAssertions(input: SuggestAssertionsInput): AssertionSuggestion[] {
  const existing = new Set(
    (input.existing ?? []).flatMap((assertion) => {
      const print = fingerprint(assertion);
      return print === undefined ? [] : [print];
    })
  );

  const suggestions: AssertionSuggestion[] = [];
  const seen = new Set<string>();
  for (const candidate of buildCandidates(input)) {
    const id = `suggested-${stableHash(
      `${input.seed ?? ""}:${candidate.kind}:${canonicalStringify(candidate.config as JsonValue)}`
    )}`;
    const assertion = {
      id,
      kind: candidate.kind,
      label: candidate.label,
      enabled: true,
      config: candidate.config,
    } as DeclarativeApiAssertion;
    const normalized = normalizeAssertion(assertion);
    // A candidate that cannot be normalized would be rejected on save, so it is
    // never offered — a suggestion that does not apply is worse than none.
    if (!normalized.ok) continue;
    const print = fingerprint(normalized.assertion);
    if (print === undefined || seen.has(print)) continue;
    seen.add(print);
    suggestions.push({
      id,
      assertion: normalized.assertion,
      reason: candidate.reason,
      ...(candidate.dimension ? { dimension: candidate.dimension } : {}),
      alreadyPresent: existing.has(print),
    });
  }
  return suggestions;
}

export type PromotionResult =
  | { ok: true; assertion: DeclarativeApiAssertion; changed: boolean }
  | { ok: false; reason: string };

/**
 * Turn an observed value into the expectation.
 *
 * The common repair after an intentional API change is "the actual is right
 * now" — done by hand it means retyping a value into a form. Promotion narrows
 * an existence or type check into an equality as well, which is how a thin
 * assertion becomes a real one without re-authoring it.
 */
export function promoteActualToExpected(
  assertion: AnyApiAssertion,
  actual: unknown
): PromotionResult {
  const normalized = normalizeAssertion(assertion);
  if (!normalized.ok) return { ok: false, reason: "The assertion could not be read." };
  const current = normalized.assertion;

  const rebuilt = ((): DeclarativeApiAssertion | undefined => {
    switch (current.kind) {
      case "status-equals":
        return typeof actual === "number"
          ? { ...current, config: { status: actual } }
          : undefined;
      case "header-equals":
        return typeof actual === "string"
          ? { ...current, config: { ...current.config, value: actual } }
          : undefined;
      case "content-type":
        return typeof actual === "string"
          ? { ...current, config: { mediaType: actual.split(";")[0].trim() } }
          : undefined;
      case "body-path-equals":
        return { ...current, config: { ...current.config, value: actual as JsonValue } };
      case "body-path-exists":
      case "body-path-type":
        // Existence and type are the weakest useful checks; promoting to the
        // observed value is the point of the button.
        return {
          id: current.id,
          kind: "body-path-equals",
          label: current.label,
          enabled: current.enabled,
          config: { path: current.config.path, value: actual as JsonValue },
        };
      case "response-time-under":
        return typeof actual === "number"
          ? { ...current, config: { maxMs: latencyBudgetFor(actual) } }
          : undefined;
      default:
        return undefined;
    }
  })();

  if (!rebuilt) {
    return { ok: false, reason: `${current.kind} has no value to promote.` };
  }
  const validated = normalizeAssertion(rebuilt);
  if (!validated.ok) {
    return { ok: false, reason: validated.errors[0]?.message ?? "The promoted value is not valid." };
  }
  return {
    ok: true,
    assertion: validated.assertion,
    changed: fingerprint(current) !== fingerprint(validated.assertion),
  };
}
