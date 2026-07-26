import { seededInteger, seededText } from "./deterministic";
import { addSkip, addValue, type GenerationContext } from "./generation-context";
import { generateArrayValues, generateObjectValues } from "./composite-generation";
import { generateCompositionValues } from "./composition-generation";
import {
  childProvenance,
  finiteNumber,
  numberConstraint,
  representativeValue,
  schemaObject,
  schemaType,
  unsafeSchemaKeys,
  type JsonObject,
} from "./schema-core";
import type { GenerationProvenance } from "./types";
import { schemaCanGenerate, valueClearlyValid } from "./schema-validation";
import { snapshotJsonValue } from "./safe-json";

type SafePattern = { characters: string; minimum: number; maximum: number };

function expandCharacterClass(source: string): string | undefined {
  let characters = "";
  for (let index = 0; index < source.length; index += 1) {
    if (index + 2 < source.length && source[index + 1] === "-") {
      const first = source.charCodeAt(index);
      const last = source.charCodeAt(index + 2);
      if (last < first || last - first > 62) return undefined;
      for (let code = first; code <= last; code += 1) characters += String.fromCharCode(code);
      index += 2;
    } else characters += source[index];
  }
  return characters || undefined;
}

function safePattern(pattern: unknown, context: GenerationContext): SafePattern | undefined {
  if (typeof pattern !== "string" || pattern.length > context.limits.maxPatternLength) return undefined;
  const match = /^\^\[([A-Za-z0-9_-]+)\]\{(\d+)(?:,(\d+))?\}\$$/.exec(pattern);
  if (!match) return undefined;
  const characters = expandCharacterClass(match[1]);
  const minimum = Number(match[2]);
  const maximum = Number(match[3] ?? match[2]);
  if (!characters || !Number.isSafeInteger(minimum) || !Number.isSafeInteger(maximum) || maximum < minimum) {
    return undefined;
  }
  if (minimum > context.limits.maxTextLength || maximum > context.limits.maxTextLength) return undefined;
  return { characters, minimum, maximum };
}

function patternMatches(value: string, pattern: SafePattern): boolean {
  const characters = new Set(pattern.characters);
  const points = Array.from(value);
  return points.length >= pattern.minimum
    && points.length <= pattern.maximum
    && points.every((point) => characters.has(point));
}

const FORMAT_VALUES: Record<string, (seed: string) => [string, string]> = {
  uuid: (seed) => {
    const source = Array.from({ length: 32 }, (_, index) => seededInteger(seed, `uuid-${index}`, 16).toString(16)).join("");
    return [`${source.slice(0, 8)}-${source.slice(8, 12)}-4${source.slice(13, 16)}-a${source.slice(17, 20)}-${source.slice(20)}`, "not-a-uuid"];
  },
  date: (seed) => [`2026-07-${String(1 + seededInteger(seed, "date", 28)).padStart(2, "0")}`, "2026-99-99"],
  "date-time": (seed) => [`2026-07-${String(1 + seededInteger(seed, "date-time", 28)).padStart(2, "0")}T12:34:56.000Z`, "not-a-date-time"],
  email: (seed) => [`${seededText(seed, "email", 8)}@example.test`, "missing-at.example.test"],
  uri: (seed) => [`https://example.test/${seededText(seed, "uri", 6)}`, "://invalid uri"],
  ipv4: (seed) => [`192.0.2.${1 + seededInteger(seed, "ipv4", 253)}`, "999.999.999.999"],
  ipv6: (seed) => [`2001:db8::${(1 + seededInteger(seed, "ipv6", 65_534)).toString(16)}`, "not::ipv6::value"],
};

function enumAndConstValues(
  schema: JsonObject,
  context: GenerationContext,
  provenance: GenerationProvenance
): boolean {
  if (schema.const !== undefined) {
    addValue(context, provenance, "enum-const", "const", "valid", schema.const);
    const alternative = typeof schema.const === "string"
      ? `${schema.const}-other`
      : typeof schema.const === "number"
        ? schema.const + 1
        : typeof schema.const === "boolean"
          ? !schema.const
          : schema.const === null
            ? "not-null"
            : Array.isArray(schema.const)
              ? [...schema.const, null]
              : { ...(schema.const as JsonObject), boundary_extra: true };
    addValue(context, provenance, "enum-const", "not-const", "invalid", alternative);
    return true;
  }
  if (!Array.isArray(schema.enum)) return false;
  if (schema.enum.length === 0) {
    addSkip(context, provenance, "impossible-enum", "An empty enum has no valid value.", "enum-const");
    return true;
  }
  const unconstrained = { ...schema, enum: undefined };
  let generated = 0;
  const choices = schema.enum.slice(0, context.limits.maxChoices);
  for (const [index, value] of choices.entries()) {
    const snapshot = snapshotJsonValue(value, context.limits);
    if (snapshot.ok && valueClearlyValid(snapshot.value, unconstrained)) {
      addValue(context, provenance, "enum-const", `enum-${index}`, "valid", snapshot.value);
      generated += 1;
    } else {
      addSkip(context, provenance, "malformed-enum-member", `Enum member ${index} contradicts the schema.`, "enum-const", `enum-${index}`);
    }
  }
  if (generated === 0) addSkip(context, provenance, "impossible-enum", "No enum member satisfies the schema.", "enum-const");
  const type = schemaType(schema);
  let outside: unknown = type === "number" || type === "integer" ? 9_999_999 : "outside-enum";
  while (choices.some((value) => Object.is(value, outside))) {
    outside = typeof outside === "number" ? outside + 1 : `${outside}-other`;
  }
  addValue(context, provenance, "enum-const", "outside-enum", "invalid", outside);
  return true;
}

function documentedRepresentatives(
  schema: JsonObject,
  context: GenerationContext,
  provenance: GenerationProvenance
): void {
  for (const key of ["example", "default"] as const) {
    if (!Object.hasOwn(schema, key)) continue;
    const value = schema[key];
    const snapshot = snapshotJsonValue(value, context.limits);
    if (snapshot.ok && valueClearlyValid(snapshot.value, schema)) {
      addValue(context, provenance, "representative", key, "valid", snapshot.value);
    } else {
      addSkip(
        context,
        provenance,
        snapshot.ok ? `malformed-${key}` : snapshot.reasonCode,
        snapshot.ok ? `Documented ${key} contradicts the schema and was skipped.` : snapshot.reason,
        "representative",
        key
      );
    }
  }
}

function stringValues(
  schema: JsonObject,
  context: GenerationContext,
  provenance: GenerationProvenance
): void {
  const min = Math.max(0, Math.floor(finiteNumber(schema.minLength) ?? 0));
  const max = Math.floor(finiteNumber(schema.maxLength) ?? context.limits.maxTextLength);
  if (finiteNumber(schema.maxLength) !== undefined && max > context.limits.maxTextLength) {
    addSkip(context, provenance, "max-text-length", "Maximum-length boundaries exceed the configured text limit.", "string-edge");
  }
  const pattern = schema.pattern === undefined ? undefined : safePattern(schema.pattern, context);
  if (schema.pattern !== undefined && !pattern) {
    addSkip(context, provenance, "unsafe-pattern", "Pattern generation is unsupported or unsafe.", "string-edge");
  }
  const format = typeof schema.format === "string" ? FORMAT_VALUES[schema.format] : undefined;
  if (schema.format !== undefined && !format) {
    addSkip(context, provenance, "unsupported-format", `Format ${String(schema.format)} is not safely supported.`, "format");
  }
  if (pattern && format) {
    addSkip(context, provenance, "unsupported-format-pattern-intersection", "Combined format and pattern constraints cannot be proven safely.", "format");
    return;
  }
  if (pattern && Math.max(pattern.minimum, min) > Math.min(pattern.maximum, max)) {
    addSkip(context, provenance, "impossible-pattern-intersection", "Pattern and length constraints have no safe intersection.", "string-edge");
    return;
  }
  const validity = (value: string) => {
    const length = Array.from(value).length;
    const valid = length >= min && length <= max
      && (!pattern || patternMatches(value, pattern))
      && !format;
    return valid ? "valid" as const : "invalid" as const;
  };
  if (schema.pattern === undefined && schema.format === undefined) {
    addValue(context, provenance, "representative", "seeded", "valid", representativeValue(schema, context, provenance, 0));
  }
  if (format) {
    const [valid, invalid] = format(`${context.seed}:${JSON.stringify(provenance)}`);
    const length = Array.from(valid).length;
    if (length >= min && length <= max) addValue(context, provenance, "format", "format-valid", "valid", valid);
    else addSkip(context, provenance, "unrepresentable-format", "A valid formatted value cannot satisfy the length bounds.", "format");
    addValue(context, provenance, "format", "format-invalid", "invalid", invalid);
  }
  if (pattern) {
    const length = Math.min(pattern.maximum, Math.max(pattern.minimum, min));
    addValue(context, provenance, "string-edge", "pattern-match", "valid", pattern.characters[0].repeat(length));
    addValue(context, provenance, "string-edge", "pattern-mismatch", "invalid", "!".repeat(Math.max(1, length)));
  }
  if (schema.pattern !== undefined && !pattern) return;
  for (const [variant, value] of [
    ["empty", ""],
    ["whitespace", " \t "],
    ["unicode", "café-東京"],
    ["emoji", "🧪🚀"],
    ["control", "line\u0000break"],
  ] as const) {
    addValue(context, provenance, "string-edge", variant, validity(value), value);
  }
  if (!format) {
    if (schema.minLength !== undefined) {
      const value = (pattern?.characters[0] ?? "a").repeat(min);
      addValue(context, provenance, "string-edge", "min-length", validity(value), value);
      if (min > 0) addValue(context, provenance, "string-edge", "below-min-length", "invalid", "a".repeat(min - 1));
    }
    if (schema.maxLength !== undefined && max <= context.limits.maxTextLength) {
      const value = (pattern?.characters[0] ?? "a").repeat(max);
      addValue(context, provenance, "string-edge", "max-length", validity(value), value);
      if (max < context.limits.maxTextLength) addValue(context, provenance, "string-edge", "above-max-length", "invalid", "a".repeat(max + 1));
    }
  }
}

function numericValues(
  schema: JsonObject,
  context: GenerationContext,
  provenance: GenerationProvenance,
  integer: boolean
): void {
  const rawNumbers = ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf"]
    .filter((key) => typeof schema[key] === "number");
  if (rawNumbers.some((key) => !Number.isFinite(schema[key] as number))) {
    addSkip(context, provenance, "non-finite-constraint", "Non-finite numeric constraints are unsupported.", "numeric-boundary");
    addSkip(context, provenance, "non-finite-value", "Non-finite JSON values are never generated.", "numeric-boundary");
    return;
  }
  const normalize = (value: number) => integer ? Math.trunc(value) : value;
  const minimum = numberConstraint(schema, "minimum");
  const maximum = numberConstraint(schema, "maximum");
  const exclusiveMinimum = numberConstraint(schema, "exclusiveMinimum")
    ?? (schema.exclusiveMinimum === true ? minimum : undefined);
  const exclusiveMaximum = numberConstraint(schema, "exclusiveMaximum")
    ?? (schema.exclusiveMaximum === true ? maximum : undefined);
  const multiple = numberConstraint(schema, "multipleOf");
  const valid = (value: number) => (
    (!integer || Number.isInteger(value))
    && Number.isFinite(value)
    && (minimum === undefined || value >= minimum)
    && (maximum === undefined || value <= maximum)
    && (exclusiveMinimum === undefined || value > exclusiveMinimum)
    && (exclusiveMaximum === undefined || value < exclusiveMaximum)
    && (multiple === undefined || Math.abs(value / multiple - Math.round(value / multiple)) < 1e-10)
  );
  const seeded = representativeValue(schema, context, provenance, 0);
  if (typeof seeded === "number" && valid(seeded)) {
    addValue(context, provenance, "representative", "seeded", "valid", seeded);
  }
  for (const [variant, value] of [["zero", 0], ["negative", -1]] as const) {
    addValue(context, provenance, "numeric-boundary", variant, valid(value) ? "valid" : "invalid", normalize(value));
  }
  const high = integer ? Number.MAX_SAFE_INTEGER : 1e12;
  addValue(context, provenance, "numeric-boundary", "high", valid(high) ? "valid" : "invalid", high);
  const stepFrom = (value: number) => integer
    ? 1
    : Math.max(Number.EPSILON, Math.abs(value) * Number.EPSILON * 2);
  if (minimum !== undefined) {
    const atMinimum = normalize(minimum);
    const belowMinimum = normalize(minimum - stepFrom(minimum));
    addValue(context, provenance, "numeric-boundary", "minimum", valid(atMinimum) ? "valid" : "invalid", atMinimum);
    addValue(context, provenance, "numeric-boundary", "below-minimum", valid(belowMinimum) ? "valid" : "invalid", belowMinimum);
  }
  if (maximum !== undefined) {
    const atMaximum = normalize(maximum);
    const aboveMaximum = normalize(maximum + stepFrom(maximum));
    addValue(context, provenance, "numeric-boundary", "maximum", valid(atMaximum) ? "valid" : "invalid", atMaximum);
    addValue(context, provenance, "numeric-boundary", "above-maximum", valid(aboveMaximum) ? "valid" : "invalid", aboveMaximum);
  }
  if (exclusiveMinimum !== undefined) {
    const above = exclusiveMinimum + (integer ? 1 : stepFrom(exclusiveMinimum));
    addValue(context, provenance, "numeric-boundary", "exclusive-minimum", "invalid", exclusiveMinimum);
    addValue(context, provenance, "numeric-boundary", "above-exclusive-minimum", valid(above) ? "valid" : "invalid", above);
  }
  if (exclusiveMaximum !== undefined) {
    const below = exclusiveMaximum - (integer ? 1 : stepFrom(exclusiveMaximum));
    addValue(context, provenance, "numeric-boundary", "exclusive-maximum", "invalid", exclusiveMaximum);
    addValue(context, provenance, "numeric-boundary", "below-exclusive-maximum", valid(below) ? "valid" : "invalid", below);
  }
  if (multiple !== undefined) {
    if (multiple <= 0) addSkip(context, provenance, "impossible-multiple-of", "multipleOf must be positive.", "numeric-boundary");
    else {
      const candidate = normalize(Math.ceil((minimum ?? 0) / multiple) * multiple || multiple);
      if (valid(candidate)) addValue(context, provenance, "numeric-boundary", "multiple", "valid", candidate);
      let invalidCandidate = integer ? undefined : candidate + multiple / 2;
      if (integer) {
        for (let offset = 1; offset <= context.limits.maxChoices && invalidCandidate === undefined; offset += 1) {
          invalidCandidate = [candidate + offset, candidate - offset].find((value) => !valid(value));
        }
      }
      if (invalidCandidate !== undefined && !valid(invalidCandidate)) {
        addValue(context, provenance, "numeric-boundary", "not-multiple", "invalid", invalidCandidate);
      } else {
        addSkip(context, provenance, "unrepresentable-not-multiple", "No bounded value violating multipleOf was found.", "numeric-boundary");
      }
    }
  }
  addSkip(context, provenance, "non-finite-value", "NaN and infinity are not valid JSON and were skipped.", "numeric-boundary");
}

export function generateSchemaValues(
  input: unknown,
  context: GenerationContext,
  provenance: GenerationProvenance,
  depth = 0
): void {
  if (depth > context.limits.maxDepth) {
    addSkip(context, provenance, "max-depth", "Schema traversal stopped at the configured depth limit.");
    return;
  }
  if (context.visitedNodes >= context.limits.maxNodes) {
    if (!context.budgetSkips.has("max-nodes")) {
      context.budgetSkips.add("max-nodes");
      addSkip(context, provenance, "max-nodes", "Schema traversal stopped at the configured node limit.");
    }
    return;
  }
  context.visitedNodes += 1;
  const schema = schemaObject(input);
  if (!schema) {
    addSkip(context, provenance, "malformed-schema", "Schema must be an object.");
    return;
  }
  if (context.ancestors.has(schema)) {
    addSkip(context, provenance, "cyclic-schema", "A cyclic schema was skipped.");
    return;
  }
  context.ancestors.add(schema);
  if (!schemaCanGenerate(schema, context, provenance)) {
    context.ancestors.delete(schema);
    return;
  }
  if (generateCompositionValues(schema, context, provenance, depth, generateSchemaValues)) {
    context.ancestors.delete(schema);
    return;
  }
  const type = schemaType(schema);
  documentedRepresentatives(schema, context, provenance);
  const nullable = schema.nullable === true
    || (Array.isArray(schema.type) && schema.type.includes("null"))
    || type === "null";
  if (type !== "null") {
    addValue(context, provenance, "boolean-null", nullable ? "nullable" : "non-nullable", nullable ? "valid" : "invalid", null);
    const wrongType = type === "object" ? [] : type === "array" ? {} : type === "string" ? 42 : "wrong-type";
    addValue(context, provenance, "type-mutation", "wrong-type", "invalid", wrongType);
  }
  if (enumAndConstValues(schema, context, provenance)) {
    context.ancestors.delete(schema);
    return;
  }
  if (type === "string") stringValues(schema, context, provenance);
  else if (type === "integer" || type === "number") numericValues(schema, context, provenance, type === "integer");
  else if (type === "boolean") {
    addValue(context, provenance, "boolean-null", "true", "valid", true);
    addValue(context, provenance, "boolean-null", "false", "valid", false);
  } else if (type === "null") addValue(context, provenance, "boolean-null", "null", "valid", null);
  else if (type === "array") {
    generateArrayValues(schema, context, provenance, depth, generateSchemaValues);
  } else if (type === "object") {
    const properties = schemaObject(schema.properties) ?? {};
    for (const name of Object.keys(properties).filter((name) => unsafeSchemaKeys.has(name))) {
      addSkip(context, childProvenance(provenance, `properties.${name}`), "unsafe-property", `Property ${name} is unsafe and was skipped.`);
    }
    generateObjectValues(schema, context, provenance, depth, generateSchemaValues);
  } else addSkip(context, provenance, "unknown-type", "Schema type could not be determined safely.");
  context.ancestors.delete(schema);
}
