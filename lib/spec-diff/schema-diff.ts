import { compareCodeUnits } from "@/lib/testing/deterministic-order";
import type { SpecChangeDirection, SpecChangeImpact } from "./types";

/**
 * Structural comparison of two JSON Schemas, judged by direction.
 *
 * A request schema is a demand on the caller: tightening it breaks them. A
 * response schema is a promise to the caller: loosening it breaks them. Every
 * verdict here flows from that one asymmetry, which is why `direction` is a
 * required argument rather than an option.
 */

export type SchemaChange = {
  kind:
    | "schema-property-added"
    | "schema-property-removed"
    | "schema-property-now-required"
    | "schema-property-now-optional"
    | "schema-type-changed"
    | "schema-enum-narrowed"
    | "schema-enum-widened"
    | "schema-constraint-tightened"
    | "schema-constraint-relaxed";
  impact: SpecChangeImpact;
  location: string;
  detail: string;
  before?: string;
  after?: string;
};

type SchemaNode = Record<string, unknown>;

const MAX_DEPTH = 8;
const MAX_CHANGES = 200;

function node(value: unknown): SchemaNode | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as SchemaNode)
    : undefined;
}

function properties(schema: SchemaNode): Record<string, unknown> {
  const own = node(schema.properties);
  return own ?? {};
}

function requiredNames(schema: SchemaNode): Set<string> {
  return new Set(
    Array.isArray(schema.required)
      ? schema.required.filter((entry): entry is string => typeof entry === "string")
      : []
  );
}

function typeOf(schema: SchemaNode): string | undefined {
  if (typeof schema.type === "string") return schema.type;
  if (Array.isArray(schema.type)) {
    return [...schema.type].filter((entry) => typeof entry === "string").sort().join("|");
  }
  return undefined;
}

function enumValues(schema: SchemaNode): string[] | undefined {
  if (!Array.isArray(schema.enum)) return undefined;
  return schema.enum.map((entry) => JSON.stringify(entry)).sort(compareCodeUnits);
}

/** Numeric and length bounds, paired with which way tightening goes. */
const LOWER_BOUNDS = ["minimum", "minLength", "minItems", "minProperties"] as const;
const UPPER_BOUNDS = ["maximum", "maxLength", "maxItems", "maxProperties"] as const;

function numberAt(schema: SchemaNode, key: string): number | undefined {
  const value = schema[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function join(parent: string, segment: string): string {
  return parent.length === 0 ? segment : `${parent}.${segment}`;
}

/**
 * A tightened constraint demands more of whoever produces the value. On a
 * request that is the caller, so it breaks them; on a response it is the
 * server, so callers are unaffected or better off.
 */
function constraintImpact(
  direction: SpecChangeDirection,
  tightened: boolean
): SpecChangeImpact {
  if (direction === "request") return tightened ? "breaking" : "additive";
  return tightened ? "additive" : "breaking";
}

function compareConstraints(
  before: SchemaNode,
  after: SchemaNode,
  path: string,
  direction: SpecChangeDirection,
  changes: SchemaChange[]
): void {
  for (const key of LOWER_BOUNDS) {
    const from = numberAt(before, key);
    const to = numberAt(after, key);
    if (from === to) continue;
    // A raised lower bound (or a newly introduced one) demands more.
    const tightened = to !== undefined && (from === undefined || to > from);
    changes.push({
      kind: tightened ? "schema-constraint-tightened" : "schema-constraint-relaxed",
      impact: constraintImpact(direction, tightened),
      location: join(path, key),
      detail: `${key} changed from ${from ?? "unset"} to ${to ?? "unset"}.`,
      before: String(from ?? "unset"),
      after: String(to ?? "unset"),
    });
  }
  for (const key of UPPER_BOUNDS) {
    const from = numberAt(before, key);
    const to = numberAt(after, key);
    if (from === to) continue;
    // A lowered upper bound (or a newly introduced one) demands more.
    const tightened = to !== undefined && (from === undefined || to < from);
    changes.push({
      kind: tightened ? "schema-constraint-tightened" : "schema-constraint-relaxed",
      impact: constraintImpact(direction, tightened),
      location: join(path, key),
      detail: `${key} changed from ${from ?? "unset"} to ${to ?? "unset"}.`,
      before: String(from ?? "unset"),
      after: String(to ?? "unset"),
    });
  }
}

function compareEnums(
  before: SchemaNode,
  after: SchemaNode,
  path: string,
  direction: SpecChangeDirection,
  changes: SchemaChange[]
): void {
  const from = enumValues(before);
  const to = enumValues(after);
  if (!from || !to) return;
  const removed = from.filter((entry) => !to.includes(entry));
  const added = to.filter((entry) => !from.includes(entry));
  if (removed.length > 0) {
    // Fewer accepted values on a request breaks callers sending one of them;
    // fewer returned values on a response is a promise nobody relied on.
    changes.push({
      kind: "schema-enum-narrowed",
      impact: direction === "request" ? "breaking" : "additive",
      location: join(path, "enum"),
      detail: `No longer allows ${removed.join(", ")}.`,
      before: from.join(", "),
      after: to.join(", "),
    });
  }
  if (added.length > 0) {
    // A new value a caller might receive is a case they do not handle.
    changes.push({
      kind: "schema-enum-widened",
      impact: direction === "response" ? "breaking" : "additive",
      location: join(path, "enum"),
      detail: `Now allows ${added.join(", ")}.`,
      before: from.join(", "),
      after: to.join(", "),
    });
  }
}

export function diffSchemas(
  before: unknown,
  after: unknown,
  direction: SpecChangeDirection,
  path = ""
): SchemaChange[] {
  const changes: SchemaChange[] = [];
  walk(before, after, direction, path, 0, changes);
  return changes;
}

function walk(
  beforeValue: unknown,
  afterValue: unknown,
  direction: SpecChangeDirection,
  path: string,
  depth: number,
  changes: SchemaChange[]
): void {
  if (depth > MAX_DEPTH || changes.length >= MAX_CHANGES) return;
  const before = node(beforeValue);
  const after = node(afterValue);
  if (!before || !after) return;

  const beforeType = typeOf(before);
  const afterType = typeOf(after);
  if (beforeType !== afterType && (beforeType || afterType)) {
    changes.push({
      kind: "schema-type-changed",
      // Neither side can absorb a type change; it breaks whoever reads it.
      impact: "breaking",
      location: join(path, "type"),
      detail: `Type changed from ${beforeType ?? "unspecified"} to ${afterType ?? "unspecified"}.`,
      before: beforeType,
      after: afterType,
    });
  }

  compareEnums(before, after, path, direction, changes);
  compareConstraints(before, after, path, direction, changes);

  const beforeProperties = properties(before);
  const afterProperties = properties(after);
  const beforeRequired = requiredNames(before);
  const afterRequired = requiredNames(after);
  const names = [
    ...new Set([...Object.keys(beforeProperties), ...Object.keys(afterProperties)]),
  ].sort(compareCodeUnits);

  for (const name of names) {
    if (changes.length >= MAX_CHANGES) return;
    const inBefore = name in beforeProperties;
    const inAfter = name in afterProperties;
    const location = join(path, name);

    if (!inBefore && inAfter) {
      const nowRequired = afterRequired.has(name);
      changes.push({
        kind: "schema-property-added",
        // A new required request field is one no caller is sending. A new
        // response field is simply more than they asked for.
        impact: direction === "request" && nowRequired ? "breaking" : "additive",
        location,
        detail:
          direction === "request" && nowRequired
            ? `New required request property "${name}".`
            : `New property "${name}".`,
        after: name,
      });
      continue;
    }

    if (inBefore && !inAfter) {
      changes.push({
        kind: "schema-property-removed",
        // A field the response no longer returns is one callers may read. A
        // request field the server stopped accepting is usually ignored.
        impact: direction === "response" ? "breaking" : "additive",
        location,
        detail: `Property "${name}" was removed.`,
        before: name,
      });
      continue;
    }

    if (!beforeRequired.has(name) && afterRequired.has(name)) {
      changes.push({
        kind: "schema-property-now-required",
        impact: direction === "request" ? "breaking" : "additive",
        location,
        detail: `"${name}" is now required.`,
      });
    } else if (beforeRequired.has(name) && !afterRequired.has(name)) {
      changes.push({
        kind: "schema-property-now-optional",
        // A response field that used to always arrive and now may not is
        // exactly the change that produces undefined at a caller.
        impact: direction === "response" ? "breaking" : "additive",
        location,
        detail: `"${name}" is no longer guaranteed.`,
      });
    }

    walk(beforeProperties[name], afterProperties[name], direction, location, depth + 1, changes);
  }

  const beforeItems = before.items;
  const afterItems = after.items;
  if (beforeItems !== undefined || afterItems !== undefined) {
    walk(beforeItems, afterItems, direction, join(path, "items"), depth + 1, changes);
  }
}
