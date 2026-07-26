import { compileSafeRegex } from "./assertion-safety";
import type { JsonValue, RequestMutation } from "./types";

export type SchemaObject = Record<string, unknown>;
export type DerivedMutationValue =
  | { ok: true; value: JsonValue }
  | { ok: false; reason: string };

export function schemaObject(value: unknown): SchemaObject | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as SchemaObject
    : undefined;
}

export function schemaType(schema: SchemaObject): string | undefined {
  const raw = schema.type;
  if (typeof raw === "string") return raw;
  return Array.isArray(raw)
    ? raw.find((value): value is string => typeof value === "string" && value !== "null")
    : undefined;
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function outsideEnum(schema: SchemaObject): DerivedMutationValue {
  if (!Array.isArray(schema.enum) || schema.enum.length === 0) {
    return { ok: false, reason: "the target schema has no non-empty enum" };
  }
  const enumValues = schema.enum;
  const first = enumValues[0];
  const candidates: JsonValue[] = typeof first === "string"
    ? ["__contract_tester_outside_enum__", "outside-enum-2"]
    : typeof first === "number"
      ? [first + 1, first - 1]
      : typeof first === "boolean"
        ? [!first]
        : first === null
          ? ["__contract_tester_outside_enum__"]
          : [];
  const candidate = candidates.find((value) =>
    (typeof value !== "number" || Number.isFinite(value)) &&
    !enumValues.some((item) => sameJson(item, value))
  );
  return candidate === undefined
    ? { ok: false, reason: "a type-compatible outside-enum value cannot be derived" }
    : { ok: true, value: candidate };
}

function repeatedArray(length: number): DerivedMutationValue {
  if (!Number.isSafeInteger(length) || length < 0 || length > 10_000) {
    return { ok: false, reason: "the derived array boundary exceeds the item limit" };
  }
  return { ok: true, value: Array.from({ length }, () => null) };
}

function repeatedObject(length: number): DerivedMutationValue {
  if (!Number.isSafeInteger(length) || length < 0 || length > 10_000) {
    return { ok: false, reason: "the derived object boundary exceeds the property limit" };
  }
  return {
    ok: true,
    value: Object.fromEntries(Array.from({ length }, (_, index) => [`mutation_property_${index}`, null])),
  };
}

function structuralBoundary(
  schema: SchemaObject,
  direction: "below" | "above"
): DerivedMutationValue {
  const type = schemaType(schema);
  const keyword = direction === "below" ? "min" : "max";
  const delta = direction === "below" ? -1 : 1;
  if (type === "string") {
    const boundary = schema[`${keyword}Length`];
    if (!Number.isSafeInteger(boundary) || (boundary as number) < 0) {
      return { ok: false, reason: `the target schema has no string ${keyword}Length` };
    }
    const length = (boundary as number) + delta;
    if (length < 0 || length > 16_384) {
      return { ok: false, reason: "the derived string boundary exceeds the value limit" };
    }
    return { ok: true, value: "x".repeat(length) };
  }
  if (type === "array") {
    const boundary = schema[`${keyword}Items`];
    if (!Number.isSafeInteger(boundary) || (boundary as number) < 0) {
      return { ok: false, reason: `the target schema has no array ${keyword}Items` };
    }
    return repeatedArray((boundary as number) + delta);
  }
  if (type === "object") {
    const boundary = schema[`${keyword}Properties`];
    if (!Number.isSafeInteger(boundary) || (boundary as number) < 0) {
      return { ok: false, reason: `the target schema has no object ${keyword}Properties` };
    }
    return repeatedObject((boundary as number) + delta);
  }
  const keys = direction === "below"
    ? ["minimum", "exclusiveMinimum"]
    : ["maximum", "exclusiveMaximum"];
  const found = keys.map((key) => schema[key]).find((value) => typeof value === "number" && Number.isFinite(value));
  if (typeof found !== "number") return { ok: false, reason: `the target schema has no numeric ${direction === "below" ? "minimum" : "maximum"}` };
  let boundary = found;
  const step = type === "integer" ? 1 : Math.max(1, Math.abs(boundary) * 0.01);
  boundary = direction === "below" ? boundary - step : boundary + step;
  return Number.isFinite(boundary)
    ? { ok: true, value: boundary }
    : { ok: false, reason: "a finite boundary value cannot be derived" };
}

function invalidFormat(schema: SchemaObject): DerivedMutationValue {
  const format = schema.format;
  const values: Record<string, string> = {
    uuid: "not-a-uuid",
    email: "not-an-email",
    "date-time": "not-a-date-time",
    date: "not-a-date",
    time: "not-a-time",
    uri: "not a uri",
    url: "not a url",
    hostname: "not_a_hostname",
    ipv4: "999.999.999.999",
    ipv6: "not-an-ipv6",
  };
  return typeof format === "string" && values[format]
    ? { ok: true, value: values[format] }
    : { ok: false, reason: `format ${String(format ?? "(missing)")} has no safe deterministic invalid value` };
}

function patternMismatch(schema: SchemaObject): DerivedMutationValue {
  if (typeof schema.pattern !== "string") return { ok: false, reason: "the target schema has no pattern" };
  const regex = compileSafeRegex(schema.pattern, "u");
  if (!regex) return { ok: false, reason: "the target schema pattern is unsafe or invalid" };
  const candidates = ["__contract_tester_pattern_mismatch__", "", "☃", "0"];
  const value = candidates.find((candidate) => !regex.test(candidate));
  return value === undefined
    ? { ok: false, reason: "a deterministic pattern mismatch cannot be derived" }
    : { ok: true, value };
}

export function deriveMutationValue(
  mutation: RequestMutation,
  schema: SchemaObject
): DerivedMutationValue {
  if (mutation.kind === "set" || mutation.kind === "additional-property") {
    return { ok: true, value: structuredClone(mutation.value) };
  }
  const type = schemaType(schema);
  if (mutation.kind === "null") return { ok: true, value: null };
  if (mutation.kind === "empty") {
    if (type === "string") return { ok: true, value: "" };
    if (type === "array") return { ok: true, value: [] };
    if (type === "object") return { ok: true, value: {} };
    return { ok: false, reason: "empty requires a string, array, or object schema" };
  }
  if (mutation.kind === "whitespace") return type === "string"
    ? { ok: true, value: "   " }
    : { ok: false, reason: "whitespace requires a string schema" };
  if (mutation.kind === "wrong-type") {
    const values: Record<string, JsonValue> = {
      string: 123, integer: "not-an-integer", number: "not-a-number",
      boolean: "not-a-boolean", array: {}, object: [],
    };
    return type && values[type] !== undefined
      ? { ok: true, value: values[type] }
      : { ok: false, reason: "the target schema has no supported type" };
  }
  if (mutation.kind === "invalid-format") return invalidFormat(schema);
  if (mutation.kind === "outside-enum") return outsideEnum(schema);
  if (mutation.kind === "below-min") return structuralBoundary(schema, "below");
  if (mutation.kind === "above-max") return structuralBoundary(schema, "above");
  if (mutation.kind === "pattern-mismatch") return patternMismatch(schema);
  return { ok: false, reason: `mutation kind ${mutation.kind} does not derive a scalar value` };
}
