import { stableHash } from "@/lib/swagger/hash";
import { compareCodeUnits } from "@/lib/testing/deterministic-order";

/**
 * Turning a mock into a stand-in you can actually test against.
 *
 * A mock that always returns the documented happy path only proves a client
 * works when nothing goes wrong — which is the case nobody needs help with.
 * The useful behaviours are the awkward ones: slow, broken, rate-limited, and
 * stateful.
 *
 * Everything here is **explicit and deterministic**. A mock that randomly fails
 * 5% of requests makes a red build unreproducible, so failure is selected by
 * scenario rather than by chance, and any seeded variation is derived from the
 * request itself.
 */

export type MockScenarioKind =
  | "documented"
  | "slow"
  | "error"
  | "rate-limited"
  | "unavailable"
  | "empty";

export type MockScenario = {
  id: string;
  name: string;
  kind: MockScenarioKind;
  /** Applies to matching operations only; empty means every operation. */
  operationKeys: string[];
  /** Fixed delay in milliseconds, for `slow` and as a floor for others. */
  latencyMs: number;
  /** Status for `error`; ignored by other kinds. */
  status?: number;
};

export const SCENARIO_PRESETS: Array<Omit<MockScenario, "id" | "operationKeys">> = [
  { name: "As documented", kind: "documented", latencyMs: 0 },
  { name: "Slow (2s)", kind: "slow", latencyMs: 2_000 },
  { name: "Server error", kind: "error", latencyMs: 0, status: 500 },
  { name: "Rate limited", kind: "rate-limited", latencyMs: 0 },
  { name: "Unavailable", kind: "unavailable", latencyMs: 0 },
  { name: "Empty collection", kind: "empty", latencyMs: 0 },
];

export type ScenarioEffect = {
  /** Milliseconds the mock should wait before responding. */
  delayMs: number;
  /** When set, replaces the documented response entirely. */
  override?: {
    status: number;
    body: unknown;
    headers?: Record<string, string>;
  };
  /** When true, an array-shaped documented body is emptied. */
  emptyCollection: boolean;
};

function appliesTo(scenario: MockScenario, operationKey: string): boolean {
  return scenario.operationKeys.length === 0 || scenario.operationKeys.includes(operationKey);
}

export function scenarioEffect(
  scenario: MockScenario | undefined,
  operationKey: string
): ScenarioEffect {
  if (!scenario || !appliesTo(scenario, operationKey)) {
    return { delayMs: 0, emptyCollection: false };
  }

  switch (scenario.kind) {
    case "slow":
      return { delayMs: scenario.latencyMs, emptyCollection: false };
    case "error":
      return {
        delayMs: scenario.latencyMs,
        emptyCollection: false,
        override: {
          status: scenario.status ?? 500,
          body: { error: "Injected failure from the active mock scenario." },
        },
      };
    case "rate-limited":
      return {
        delayMs: scenario.latencyMs,
        emptyCollection: false,
        override: {
          status: 429,
          // A retry-after is what a client's backoff logic actually reads, so a
          // rate-limit scenario without one tests nothing useful.
          headers: { "retry-after": "1" },
          body: { error: "Rate limit exceeded." },
        },
      };
    case "unavailable":
      return {
        delayMs: scenario.latencyMs,
        emptyCollection: false,
        override: {
          status: 503,
          headers: { "retry-after": "5" },
          body: { error: "Service unavailable." },
        },
      };
    case "empty":
      return { delayMs: scenario.latencyMs, emptyCollection: true };
    default:
      return { delayMs: scenario.latencyMs, emptyCollection: false };
  }
}

/**
 * Records written through the mock, so a client can create then read.
 *
 * Kept per collection path and bounded. This is not a database — it is enough
 * state for "POST then GET returns what I posted", which is the sequence that
 * exposes most client bugs and that a stateless mock cannot express at all.
 */
export type MockStore = {
  records: Map<string, Map<string, unknown>>;
};

export const MAX_RECORDS_PER_COLLECTION = 200;

export function createMockStore(): MockStore {
  return { records: new Map() };
}

function collectionOf(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  // `/posts/42` and `/posts` share the collection `/posts`, which is what makes
  // a create visible to the matching read.
  const withoutId = /^[0-9a-f-]{6,}$|^\d+$/i.test(segments[segments.length - 1] ?? "")
    ? segments.slice(0, -1)
    : segments;
  return `/${withoutId.join("/")}`;
}

function identifierOf(pathname: string): string | undefined {
  const last = pathname.split("/").filter(Boolean).pop();
  return last && /^[0-9a-f-]{6,}$|^\d+$/i.test(last) ? last : undefined;
}

export type StatefulOutcome =
  | { kind: "created"; id: string; record: unknown }
  | { kind: "found"; record: unknown }
  | { kind: "listed"; records: unknown[] }
  | { kind: "deleted" }
  | { kind: "missing" }
  | { kind: "passthrough" };

/**
 * Applies a request to the store.
 *
 * Only the shapes a mock can honestly serve are handled; anything else falls
 * through to the documented response rather than inventing behaviour.
 */
export function applyStateful(
  store: MockStore,
  input: { method: string; pathname: string; body?: unknown; seed: string }
): StatefulOutcome {
  const collection = collectionOf(input.pathname);
  const identifier = identifierOf(input.pathname);
  const bucket = store.records.get(collection) ?? new Map<string, unknown>();

  if (input.method === "POST" && !identifier) {
    if (bucket.size >= MAX_RECORDS_PER_COLLECTION) return { kind: "passthrough" };
    // Derived from the payload, so the same create twice yields the same id and
    // a replayed suite stays reproducible.
    const id = stableHash(`${input.seed}:${collection}:${JSON.stringify(input.body ?? {})}`);
    const record =
      input.body !== null && typeof input.body === "object" && !Array.isArray(input.body)
        ? { id, ...(input.body as Record<string, unknown>) }
        : { id, value: input.body ?? null };
    bucket.set(id, record);
    store.records.set(collection, bucket);
    return { kind: "created", id, record };
  }

  if (input.method === "GET" && identifier) {
    const record = bucket.get(identifier);
    return record === undefined ? { kind: "missing" } : { kind: "found", record };
  }

  if (input.method === "GET" && !identifier && bucket.size > 0) {
    return {
      kind: "listed",
      records: [...bucket.entries()]
        .sort(([left], [right]) => compareCodeUnits(left, right))
        .map(([, record]) => record),
    };
  }

  if ((input.method === "PUT" || input.method === "PATCH") && identifier) {
    const existing = bucket.get(identifier);
    if (existing === undefined) return { kind: "missing" };
    const record = {
      ...(existing as Record<string, unknown>),
      ...(input.body !== null && typeof input.body === "object" && !Array.isArray(input.body)
        ? (input.body as Record<string, unknown>)
        : {}),
      id: identifier,
    };
    bucket.set(identifier, record);
    return { kind: "found", record };
  }

  if (input.method === "DELETE" && identifier) {
    if (!bucket.has(identifier)) return { kind: "missing" };
    bucket.delete(identifier);
    return { kind: "deleted" };
  }

  return { kind: "passthrough" };
}
