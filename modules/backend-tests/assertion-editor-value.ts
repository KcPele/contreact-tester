import type { AnyAssertionKind } from "@/lib/testing/types";
import type { AssertionFieldInput } from "./assertion-editor-catalogue";

export type InvalidAssertionField = {
  __invalidAssertionField: true;
  raw: string;
};

export function invalidAssertionField(raw: string): InvalidAssertionField {
  return { __invalidAssertionField: true, raw };
}

export function isInvalidAssertionField(value: unknown): value is InvalidAssertionField {
  return Boolean(
    value && typeof value === "object" &&
    (value as InvalidAssertionField).__invalidAssertionField === true
  );
}

export function assertionFieldText(input: AssertionFieldInput, value: unknown): string {
  if (isInvalidAssertionField(value)) return value.raw;
  if (value === undefined) return "";
  if (input === "statuses" && Array.isArray(value)) return value.join(", ");
  if (input === "json") return JSON.stringify(value, null, 2);
  return String(value);
}

export function parseAssertionField(input: AssertionFieldInput, raw: string): unknown {
  if (input === "number") {
    if (raw.trim() === "") return undefined;
    const value = Number(raw);
    return Number.isFinite(value) ? value : invalidAssertionField(raw);
  }
  if (input === "statuses") {
    const items = raw.split(",").map((item) => item.trim()).filter(Boolean);
    const values = items.map(Number);
    return items.length > 0 && values.every(Number.isInteger)
      ? values
      : invalidAssertionField(raw);
  }
  if (input === "json") {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return invalidAssertionField(raw);
    }
  }
  return raw;
}

export function updateAssertionConfig(
  kind: AnyAssertionKind,
  config: Record<string, unknown>,
  key: string,
  value: unknown
): Record<string, unknown> {
  if (kind === "payload-size" && key === "operator") {
    return value === "between"
      ? { operator: value, min: 0, max: 1_048_576 }
      : { operator: value, value: 1_048_576 };
  }
  if (kind === "cookie-attribute" && key === "attribute") {
    const booleanAttribute = value === "secure" || value === "httponly";
    return { ...config, attribute: value, value: booleanAttribute ? true : "" };
  }
  if (value === undefined) {
    const next = { ...config };
    delete next[key];
    return next;
  }
  return { ...config, [key]: value };
}
