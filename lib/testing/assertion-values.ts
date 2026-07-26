import { validateJsonValue } from "./assertion-safety";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function valueType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number" && Number.isInteger(value)) return "integer";
  return typeof value;
}

export function deepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => deepEqual(item, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return leftKeys.length === rightKeys.length && leftKeys.every((key) =>
    Object.prototype.hasOwnProperty.call(right, key) && deepEqual(left[key], right[key])
  );
}

export function isSubset(actual: unknown, expected: unknown): boolean {
  if (!isRecord(expected)) return deepEqual(actual, expected);
  if (!isRecord(actual)) return false;
  return Object.keys(expected).every((key) =>
    Object.prototype.hasOwnProperty.call(actual, key) && isSubset(actual[key], expected[key])
  );
}

export function containsValue(actual: unknown, expected: unknown): boolean {
  if (typeof actual === "string" && typeof expected === "string") {
    return actual.includes(expected);
  }
  if (Array.isArray(actual)) return actual.some((item) => deepEqual(item, expected));
  return isRecord(actual) && isRecord(expected) && isSubset(actual, expected);
}

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) =>
      `${JSON.stringify(key)}:${canonicalize(value[key])}`
    ).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function jsonKey(value: unknown): string | undefined {
  return validateJsonValue(value) ? undefined : canonicalize(value);
}

export function jsonSafeEvidence(value: unknown): unknown {
  const error = validateJsonValue(value);
  return error ? `[Unavailable: ${error}]` : structuredClone(value);
}

export function matchesSize(size: number, min?: number, max?: number): boolean {
  return (min === undefined || size >= min) && (max === undefined || size <= max);
}

export function expectedSize(min?: number, max?: number): string {
  if (min !== undefined && max !== undefined) return `${min}..${max}`;
  if (min !== undefined) return `at least ${min}`;
  return `at most ${String(max)}`;
}
