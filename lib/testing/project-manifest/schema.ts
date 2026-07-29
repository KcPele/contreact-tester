import type { JsonValue } from "../types";
import { canonicalStringify } from "./canonical";
import { compareCanonicalText, UNSAFE_JSON_KEYS } from "./internal";

const MAX_SCHEMA_BYTES = 131_072;
const schemaKeys = new Set([
  "type", "format", "pattern", "minLength", "maxLength", "minimum", "maximum",
  "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "minItems", "maxItems",
  "uniqueItems", "minProperties", "maxProperties", "required", "properties", "items",
  "prefixItems", "additionalProperties", "nullable", "oneOf", "anyOf", "allOf", "not",
]);
const schemaTypes = new Set(["array", "boolean", "integer", "null", "number", "object", "string"]);
const integerKeys = new Set(["minLength", "maxLength", "minItems", "maxItems", "minProperties", "maxProperties"]);
const numberKeys = new Set(["minimum", "maximum", "multipleOf"]);
const booleanKeys = new Set(["uniqueItems", "nullable"]);

type Traversal = { visited: WeakSet<object>; nodes: number; bytes: number };

function addText(state: Traversal, value: string): void {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 128) state.bytes += 1;
    else if (code < 2_048) state.bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && index + 1 < value.length) {
      state.bytes += 4;
      index += 1;
    } else state.bytes += 3;
    if (state.bytes > MAX_SCHEMA_BYTES) throw new TypeError("Schema exceeds the byte limit");
  }
}

function visit(state: Traversal, value: object, depth: number): void {
  state.nodes += 1;
  if (depth > 24 || state.nodes > 5_000) throw new TypeError("Schema exceeds the complexity limit");
  if (state.visited.has(value)) throw new TypeError("Schema contains a repeated or cyclic object");
  state.visited.add(value);
}

function scalarValue(key: string, value: unknown, state: Traversal): JsonValue | undefined {
  if (key === "type") {
    if (typeof value !== "string" || !schemaTypes.has(value)) throw new TypeError("Schema type is invalid");
    addText(state, value);
    return value;
  }
  if (key === "format" || key === "pattern") {
    if (typeof value !== "string") throw new TypeError(`Schema ${key} must be a string`);
    addText(state, value);
    return value;
  }
  if (integerKeys.has(key)) {
    if (!Number.isSafeInteger(value) || (value as number) < 0) throw new TypeError(`Schema ${key} must be a non-negative integer`);
    return value as number;
  }
  if (numberKeys.has(key)) {
    if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`Schema ${key} must be finite`);
    return value;
  }
  if (key === "exclusiveMinimum" || key === "exclusiveMaximum") {
    if (typeof value === "boolean") return value;
    if (typeof value === "number" && Number.isFinite(value)) return value;
    throw new TypeError(`Schema ${key} must be finite or boolean`);
  }
  if (booleanKeys.has(key)) {
    if (typeof value !== "boolean") throw new TypeError(`Schema ${key} must be boolean`);
    return value;
  }
  return undefined;
}

function sanitize(
  value: unknown,
  state: Traversal,
  depth: number,
  parentKey?: string
): JsonValue | boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return parentKey ? scalarValue(parentKey, value, state) : undefined;
  }
  visit(state, value, depth);
  const result: Record<string, JsonValue> = {};
  for (const key of Object.keys(value).sort(compareCanonicalText)) {
    addText(state, key);
    if (UNSAFE_JSON_KEYS.has(key)) throw new TypeError("Schema contains an unsafe key");
    if (!schemaKeys.has(key) && parentKey !== "properties") continue;
    const child = (value as Record<string, unknown>)[key];
    if (key === "type" && Array.isArray(child)) {
      const types = child.map((item) => scalarValue("type", item, state) as string);
      result[key] = [...new Set(types)].sort(compareCanonicalText);
    } else if (key === "required" && Array.isArray(child)) {
      if (child.length > 1_000 || child.some((item) => typeof item !== "string")) {
        throw new TypeError("Schema required must be a bounded string array");
      }
      child.forEach((item) => addText(state, item as string));
      result[key] = [...new Set(child as string[])].sort(compareCanonicalText);
    } else if (["oneOf", "anyOf", "allOf", "prefixItems"].includes(key) && Array.isArray(child)) {
      if (child.length > 1_000) throw new TypeError(`Schema ${key} exceeds the item limit`);
      const schemas = child.flatMap((item) => {
        const nested = sanitize(item, state, depth + 1);
        return nested === undefined ? [] : [nested];
      });
      result[key] = key === "prefixItems" ? schemas : schemas.sort((left, right) =>
        compareCanonicalText(canonicalStringify(left), canonicalStringify(right))
      );
    } else {
      const nested = sanitize(child, state, depth + 1, key);
      if (nested !== undefined) result[key] = nested;
    }
  }
  return result;
}

export function sanitizePortableSchema(value: unknown): JsonValue | boolean | undefined {
  return sanitize(value, { visited: new WeakSet(), nodes: 0, bytes: 0 }, 0);
}

export function portableSchemaIsCanonical(value: unknown): boolean {
  try {
    const sanitized = sanitizePortableSchema(value);
    return sanitized !== undefined && canonicalStringify(sanitized) === canonicalStringify(value);
  } catch {
    return false;
  }
}
