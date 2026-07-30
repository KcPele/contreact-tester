import { contractAssertionSchema } from "@/lib/testing/contract-schema";
import type {
  ContractAssertion,
  ContractAssertionKind,
} from "@/lib/testing/contract-types";
import type { JsonValue } from "@/lib/testing/types";
import { CONTRACT_ASSERTION_CATALOGUE } from "../assertion-catalogue";

export type AssertionFieldValues = Record<string, string | boolean>;

/**
 * Interpret free-typed expected text as a JSON value. JSON scalars and
 * structures parse as themselves; anything else stays a string. Integers
 * beyond the float-safe range stay strings so uint256 expectations never
 * lose precision — the comparison primitives compare them as decimals.
 */
export function interpretJsonValue(text: string): JsonValue {
  const trimmed = text.trim();
  if (trimmed === "") return "";
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (
      typeof parsed === "number" &&
      Number.isInteger(parsed) &&
      !Number.isSafeInteger(parsed)
    ) {
      return trimmed;
    }
    return parsed as JsonValue;
  } catch {
    return trimmed;
  }
}

/** Serialize a stored config value back into an editable field value. */
export function displayJsonValue(value: JsonValue): string {
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null) return JSON.stringify(value);
  return String(value);
}

function fieldError(label: string, message: string): { ok: false; error: string } {
  return { ok: false, error: `${label}: ${message}` };
}

/**
 * Build a validated assertion from generic field values, following the
 * catalogue definition for the kind. The assembled candidate is validated
 * against the zod schema, so the form can never store an invalid config.
 */
export function buildContractAssertion(
  kind: ContractAssertionKind,
  label: string,
  values: AssertionFieldValues,
  id: string = crypto.randomUUID()
): { ok: true; assertion: ContractAssertion } | { ok: false; error: string } {
  const definition = CONTRACT_ASSERTION_CATALOGUE[kind];
  const config: Record<string, unknown> = {};

  for (const field of definition.fields) {
    const raw = values[field.key];
    const text = typeof raw === "string" ? raw.trim() : "";

    switch (field.input) {
      case "boolean":
        config[field.key] = raw === true;
        break;
      case "text":
        if (text === "" && !field.optional) return fieldError(field.label, "is required");
        if (text !== "") config[field.key] = text;
        break;
      case "path":
        if (text !== "") config[field.key] = text;
        break;
      case "decimal":
        if (text === "" && !field.optional) return fieldError(field.label, "is required");
        if (text !== "") {
          if (!/^-?\d+(\.\d+)?$/.test(text)) return fieldError(field.label, "must be a decimal number");
          config[field.key] = text;
        }
        break;
      case "integer":
        if (text === "") {
          if (!field.optional) return fieldError(field.label, "is required");
          break;
        }
        if (!/^\d+$/.test(text)) return fieldError(field.label, "must be a whole number");
        config[field.key] = Number(text);
        break;
      case "value":
        config[field.key] = interpretJsonValue(text);
        break;
      case "values":
        config[field.key] = text === ""
          ? []
          : text.split(",").map((item) => interpretJsonValue(item));
        break;
      case "select":
        config[field.key] = String(raw ?? "");
        break;
      case "json": {
        if (text === "") return fieldError(field.label, "is required");
        try {
          config[field.key] = JSON.parse(text);
        } catch {
          return fieldError(field.label, "must be valid JSON");
        }
        break;
      }
      case "target-kind":
      case "target-value":
        // Assembled after the loop into config.target.
        break;
    }
  }

  const targetKind = values.targetKind;
  if (targetKind !== undefined) {
    const targetValue = typeof values.targetValue === "string" ? values.targetValue.trim() : "";
    if (targetValue === "") return fieldError("Target", "is required");
    config.target =
      targetKind === "native-balance"
        ? { kind: "native-balance", address: targetValue }
        : { kind: "return-value", signature: targetValue };
  }

  const candidate = { id, kind, label, enabled: true, config };
  const parsed = contractAssertionSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues
        .map((issue) => `${issue.path.filter((p) => p !== "config").join(".") || "config"}: ${issue.message}`)
        .join("; "),
    };
  }
  return { ok: true, assertion: candidate as ContractAssertion };
}

/** Initial field values for the form — defaults for add, stored config for edit. */
export function fieldValuesFromConfig(
  kind: ContractAssertionKind,
  config?: Record<string, unknown>
): AssertionFieldValues {
  const definition = CONTRACT_ASSERTION_CATALOGUE[kind];
  const source = config ?? definition.defaultConfig;
  const values: AssertionFieldValues = {};
  for (const field of definition.fields) {
    const raw = source[field.key];
    switch (field.input) {
      case "boolean":
        values[field.key] = raw === true;
        break;
      case "value":
        values[field.key] = raw === undefined ? "" : displayJsonValue(raw as JsonValue);
        break;
      case "values":
        values[field.key] = Array.isArray(raw)
          ? raw.map((item) => displayJsonValue(item as JsonValue)).join(", ")
          : "";
        break;
      case "json":
        values[field.key] = raw === undefined ? "" : JSON.stringify(raw);
        break;
      default:
        values[field.key] = raw === undefined || raw === null ? "" : String(raw);
    }
  }
  const target = source.target as { kind?: string; signature?: string; address?: string } | undefined;
  if (target) {
    values.targetKind = target.kind === "native-balance" ? "native-balance" : "return-value";
    values.targetValue = target.kind === "native-balance" ? target.address ?? "" : target.signature ?? "";
  } else if (definition.fields.some((field) => field.input === "target-kind")) {
    values.targetKind = "return-value";
    values.targetValue = "";
  }
  return values;
}
