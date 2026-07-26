import { addSkip, type GenerationContext } from "./generation-context";
import { boundedOwnEntries, finiteNumber, schemaObject, schemaType, unsafeSchemaKeys, type JsonObject } from "./schema-core";
import type { GenerationProvenance } from "./types";
import { snapshotJsonValue } from "./safe-json";

const SUPPORTED_TYPES = new Set(["string", "number", "integer", "boolean", "null", "array", "object"]);
const SIZE_KEYWORDS = ["minLength", "maxLength", "minItems", "maxItems", "minProperties", "maxProperties"];
const NUMBER_KEYWORDS = ["minimum", "maximum", "multipleOf"];

function validKeywordShapes(schema: JsonObject): boolean {
  if (schema.type !== undefined && typeof schema.type !== "string"
    && !(Array.isArray(schema.type) && schema.type.every((item) => typeof item === "string"))) return false;
  if (SIZE_KEYWORDS.some((key) => schema[key] !== undefined
    && (typeof schema[key] !== "number" || !Number.isSafeInteger(schema[key] as number) || (schema[key] as number) < 0))) return false;
  if (NUMBER_KEYWORDS.some((key) => schema[key] !== undefined && typeof schema[key] !== "number")) return false;
  if (["exclusiveMinimum", "exclusiveMaximum"].some((key) => schema[key] !== undefined
    && typeof schema[key] !== "number" && typeof schema[key] !== "boolean")) return false;
  if (["pattern", "format"].some((key) => schema[key] !== undefined && typeof schema[key] !== "string")) return false;
  if (["nullable", "uniqueItems"].some((key) => schema[key] !== undefined && typeof schema[key] !== "boolean")) return false;
  if (schema.enum !== undefined && !Array.isArray(schema.enum)) return false;
  if (schema.required !== undefined
    && !(Array.isArray(schema.required) && schema.required.every((name) => typeof name === "string"))) return false;
  if (schema.properties !== undefined && !schemaObject(schema.properties)) return false;
  if (schema.items !== undefined && !schemaObject(schema.items)) return false;
  if (schema.additionalProperties !== undefined && typeof schema.additionalProperties !== "boolean"
    && !schemaObject(schema.additionalProperties)) return false;
  if (["oneOf", "anyOf", "allOf"].some((key) => schema[key] !== undefined && !Array.isArray(schema[key]))) return false;
  return true;
}

function numericValue(schema: JsonObject, name: string): number | undefined {
  return typeof schema[name] === "number" ? schema[name] as number : undefined;
}

function valueType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number" && Number.isInteger(value)) return "integer";
  return typeof value;
}

export function valueClearlyValid(value: unknown, schema: JsonObject, depth = 0): boolean {
  if (depth > 12) return false;
  if (schema.const !== undefined && !Object.is(value, schema.const)) return false;
  if (Array.isArray(schema.enum) && !schema.enum.some((item) => Object.is(item, value))) return false;
  const declared = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
  const actual = valueType(value);
  if (declared.length > 0 && !declared.includes(actual) && !(actual === "integer" && declared.includes("number"))) return false;
  if (typeof value === "string") {
    const length = Array.from(value).length;
    if (length < (finiteNumber(schema.minLength) ?? 0)) return false;
    if (length > (finiteNumber(schema.maxLength) ?? Number.MAX_SAFE_INTEGER)) return false;
    if (schema.pattern !== undefined || schema.format !== undefined) return false;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return false;
    const minimum = numericValue(schema, "minimum");
    const maximum = numericValue(schema, "maximum");
    const exclusiveMinimum = numericValue(schema, "exclusiveMinimum") ?? (schema.exclusiveMinimum === true ? minimum : undefined);
    const exclusiveMaximum = numericValue(schema, "exclusiveMaximum") ?? (schema.exclusiveMaximum === true ? maximum : undefined);
    if (minimum !== undefined && value < minimum) return false;
    if (maximum !== undefined && value > maximum) return false;
    if (exclusiveMinimum !== undefined && value <= exclusiveMinimum) return false;
    if (exclusiveMaximum !== undefined && value >= exclusiveMaximum) return false;
    const multiple = numericValue(schema, "multipleOf");
    if (multiple !== undefined && Math.abs(value / multiple - Math.round(value / multiple)) >= 1e-10) return false;
  }
  if (Array.isArray(value)) {
    if (value.length < (finiteNumber(schema.minItems) ?? 0)) return false;
    if (value.length > (finiteNumber(schema.maxItems) ?? Number.MAX_SAFE_INTEGER)) return false;
    if (schema.uniqueItems === true && new Set(value.map((item) => JSON.stringify(item))).size !== value.length) return false;
    const itemSchema = schemaObject(schema.items);
    if (itemSchema && !value.every((item) => valueClearlyValid(item, itemSchema, depth + 1))) return false;
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const entries = Object.entries(value);
    if (entries.length < (finiteNumber(schema.minProperties) ?? 0)) return false;
    if (entries.length > (finiteNumber(schema.maxProperties) ?? Number.MAX_SAFE_INTEGER)) return false;
    const properties = schemaObject(schema.properties) ?? {};
    const required = Array.isArray(schema.required) ? schema.required : [];
    if (required.some((name) => typeof name !== "string" || !Object.hasOwn(value, name))) return false;
    for (const [name, item] of entries) {
      const child = schemaObject(properties[name]);
      if (child && !valueClearlyValid(item, child, depth + 1)) return false;
      if (!child && schema.additionalProperties === false) return false;
      const additional = schemaObject(schema.additionalProperties);
      if (!child && additional && !valueClearlyValid(item, additional, depth + 1)) return false;
    }
  }
  return true;
}

export function schemaCanGenerate(
  schema: JsonObject,
  context: GenerationContext,
  provenance: GenerationProvenance
): boolean {
  if (boundedOwnEntries(schema, context.limits.maxObjectProperties + 1).length > context.limits.maxObjectProperties) {
    addSkip(context, provenance, "max-object-properties", "Schema keywords exceed the configured property limit.");
    return false;
  }
  if (!validKeywordShapes(schema)) {
    addSkip(context, provenance, "malformed-keyword", "A supported schema keyword has an invalid shape.");
    return false;
  }
  const declaredTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (declaredTypes.some((type) => type !== undefined && (typeof type !== "string" || !SUPPORTED_TYPES.has(type)))) {
    addSkip(context, provenance, "unknown-type", "Schema declares an unsupported type.");
    return false;
  }
  if (Array.isArray(schema.enum) && schema.enum.length === 0) {
    addSkip(context, provenance, "impossible-enum", "An empty enum has no valid value.", "enum-const");
    return false;
  }
  if (Array.isArray(schema.enum) && schema.enum.length > context.limits.maxChoices) {
    addSkip(context, provenance, "max-choices", "Enum generation was skipped because it exceeds the configured choice limit.", "enum-const");
    return false;
  }
  const type = schemaType(schema);
  if (schema.const !== undefined) {
    const snapshot = snapshotJsonValue(schema.const, context.limits);
    if (!snapshot.ok) {
      addSkip(context, provenance, snapshot.reasonCode, snapshot.reason, "enum-const", "const");
      return false;
    }
    if (!valueClearlyValid(snapshot.value, { ...schema, const: undefined })) {
      addSkip(context, provenance, "impossible-const", "const contradicts the surrounding schema constraints.", "enum-const");
      return false;
    }
  }
  if (type === "string") {
    const minimum = finiteNumber(schema.minLength) ?? 0;
    const maximum = finiteNumber(schema.maxLength) ?? Number.MAX_SAFE_INTEGER;
    if (minimum < 0 || maximum < 0 || minimum > maximum) {
      addSkip(context, provenance, "impossible-string-bounds", "String length constraints have no intersection.", "string-edge");
      return false;
    }
    if (minimum > context.limits.maxTextLength) {
      addSkip(context, provenance, "max-text-length", "The minimum string length exceeds the configured text limit.", "string-edge");
      return false;
    }
  }
  if (type === "number" || type === "integer") {
    const numericKeys = ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf"];
    if (numericKeys.some((name) => typeof schema[name] === "number" && !Number.isFinite(schema[name] as number))) {
      return true;
    }
    const minimum = numericValue(schema, "minimum") ?? numericValue(schema, "exclusiveMinimum");
    const maximum = numericValue(schema, "maximum") ?? numericValue(schema, "exclusiveMaximum");
    if (minimum !== undefined && maximum !== undefined && minimum > maximum) {
      addSkip(context, provenance, "impossible-numeric-bounds", "Numeric bounds have no intersection.", "numeric-boundary");
      return false;
    }
    const exclusiveLower = numericValue(schema, "exclusiveMinimum") !== undefined || schema.exclusiveMinimum === true;
    const exclusiveUpper = numericValue(schema, "exclusiveMaximum") !== undefined || schema.exclusiveMaximum === true;
    if (minimum !== undefined && maximum !== undefined && minimum === maximum && (exclusiveLower || exclusiveUpper)) {
      addSkip(context, provenance, "impossible-numeric-bounds", "Exclusive numeric bounds leave no valid value.", "numeric-boundary");
      return false;
    }
    if (numericValue(schema, "multipleOf") !== undefined && (schema.multipleOf as number) <= 0) {
      addSkip(context, provenance, "impossible-multiple-of", "multipleOf must be positive.", "numeric-boundary");
      return false;
    }
    const multiple = numericValue(schema, "multipleOf");
    if (multiple && minimum !== undefined && maximum !== undefined) {
      const first = Math.ceil(minimum / multiple) * multiple;
      if (first > maximum || (first === minimum && exclusiveLower) || (first === maximum && exclusiveUpper)) {
        addSkip(context, provenance, "impossible-multiple-of", "No multipleOf value fits inside the numeric bounds.", "numeric-boundary");
        return false;
      }
    }
    if (type === "integer" && minimum !== undefined && maximum !== undefined) {
      const first = Math.ceil(minimum + (exclusiveLower ? Number.EPSILON : 0));
      const last = Math.floor(maximum - (exclusiveUpper ? Number.EPSILON : 0));
      if (first > last) {
        addSkip(context, provenance, "impossible-integer-bounds", "Numeric bounds contain no integer.", "numeric-boundary");
        return false;
      }
    }
  }
  if (type === "array") {
    const minimum = finiteNumber(schema.minItems) ?? 0;
    const maximum = finiteNumber(schema.maxItems) ?? Number.MAX_SAFE_INTEGER;
    if (minimum < 0 || maximum < 0 || minimum > maximum) {
      addSkip(context, provenance, "impossible-array-bounds", "Array size constraints have no intersection.", "array-boundary");
      return false;
    }
    if (minimum > context.limits.maxArrayItems) {
      addSkip(context, provenance, "max-array-items", "The minimum array size exceeds the configured item limit.", "array-boundary");
      return false;
    }
  }
  if (type === "object") {
    const minimum = finiteNumber(schema.minProperties) ?? 0;
    const maximum = finiteNumber(schema.maxProperties) ?? Number.MAX_SAFE_INTEGER;
    if (minimum < 0 || maximum < 0 || minimum > maximum) {
      addSkip(context, provenance, "impossible-object-bounds", "Object property constraints have no intersection.", "object-boundary");
      return false;
    }
    if (minimum > context.limits.maxObjectProperties) {
      addSkip(context, provenance, "max-object-properties", "The minimum property count exceeds the configured limit.", "object-boundary");
      return false;
    }
    const properties = schemaObject(schema.properties) ?? {};
    const required = (Array.isArray(schema.required) ? schema.required : [])
      .filter((name): name is string => typeof name === "string");
    if (required.length > context.limits.maxObjectProperties) {
      addSkip(context, provenance, "max-object-properties", "Required properties exceed the configured limit.", "object-boundary");
      return false;
    }
    if (required.some((name) => unsafeSchemaKeys.has(name))) {
      addSkip(context, provenance, "unsafe-property", "Required properties contain an unsafe prototype key.", "object-boundary");
      return false;
    }
    if (schema.additionalProperties === false && required.some((name) => !Object.hasOwn(properties, name))) {
      addSkip(context, provenance, "impossible-required-property", "A required property is unavailable while additional properties are forbidden.", "object-boundary");
      return false;
    }
    if (required.length > maximum) {
      addSkip(context, provenance, "impossible-object-bounds", "Required properties exceed maxProperties.", "object-boundary");
      return false;
    }
    const boundedProperties = boundedOwnEntries(properties, context.limits.maxObjectProperties + 1)
      .filter(([name]) => !unsafeSchemaKeys.has(name));
    if (boundedProperties.length > context.limits.maxObjectProperties) {
      addSkip(context, provenance, "max-object-properties", "Schema properties exceed the configured limit.", "object-boundary");
      return false;
    }
    if (schema.additionalProperties === false && minimum > boundedProperties.length) {
      addSkip(context, provenance, "impossible-object-bounds", "minProperties requires forbidden additional properties.", "object-boundary");
      return false;
    }
  }
  return true;
}
