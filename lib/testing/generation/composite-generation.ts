import { addSkip, addValue, type GenerationContext } from "./generation-context";
import {
  childProvenance,
  boundedOwnEntries,
  finiteNumber,
  representativeValue,
  schemaObject,
  unsafeSchemaKeys,
  type JsonObject,
} from "./schema-core";
import type { GenerationProvenance } from "./types";
import { valueClearlyValid } from "./schema-validation";

export type RecurseGenerator = (
  input: unknown,
  context: GenerationContext,
  provenance: GenerationProvenance,
  depth: number
) => void;

function integerConstraint(schema: JsonObject, name: string, fallback: number): number {
  return Math.max(0, Math.floor(finiteNumber(schema[name]) ?? fallback));
}

function distinctItem(base: unknown, index: number): unknown {
  if (typeof base === "string") return `${base}${index}`;
  if (typeof base === "number") return base + index;
  if (typeof base === "boolean") return index % 2 === 0;
  if (base === null) return index === 0 ? null : undefined;
  return index === 0 ? base : undefined;
}

function arrayValue(
  item: JsonObject,
  count: number,
  distinct: boolean,
  context: GenerationContext,
  provenance: GenerationProvenance,
  depth: number
): unknown[] | undefined {
  const base = representativeValue(item, context, childProvenance(provenance, "items"), depth + 1);
  const values = Array.from({ length: count }, (_, index) =>
    distinct ? distinctItem(base, index) : base
  );
  if (values.some((value) => value === undefined)) return undefined;
  if (values.some((value) => !valueClearlyValid(value, item))) return undefined;
  if (distinct && new Set(values.map((value) => JSON.stringify(value))).size !== values.length) {
    return undefined;
  }
  return values;
}

export function generateArrayValues(
  schema: JsonObject,
  context: GenerationContext,
  provenance: GenerationProvenance,
  depth: number,
  recurse: RecurseGenerator
): void {
  const item = schemaObject(schema.items);
  if (!item) {
    addSkip(context, provenance, "missing-items", "Array item schema is missing or malformed.", "array-boundary");
    return;
  }
  const minimum = integerConstraint(schema, "minItems", 0);
  const declaredMaximum = finiteNumber(schema.maxItems);
  const maximum = declaredMaximum === undefined
    ? Math.max(minimum, 3)
    : Math.max(0, Math.floor(declaredMaximum));
  if (minimum > maximum) {
    addSkip(context, provenance, "impossible-array-bounds", "minItems exceeds maxItems.", "array-boundary");
    return;
  }
  const unique = schema.uniqueItems === true;
  addValue(context, provenance, "array-boundary", "empty", minimum === 0 ? "valid" : "invalid", []);

  const addSized = (variant: string, count: number, validity: "valid" | "invalid") => {
    if (count > context.limits.maxArrayItems) {
      addSkip(context, provenance, "max-array-items", `${variant} exceeds the configured array-item limit.`, "array-boundary", variant);
      return;
    }
    const value = arrayValue(item, count, unique, context, provenance, depth);
    if (value) addValue(context, provenance, "array-boundary", variant, validity, value);
    else addSkip(context, provenance, "unrepresentable-unique-items", "Distinct array items could not be generated safely.", "array-boundary", variant);
  };
  const representativeCount = Math.max(minimum, Math.min(1, maximum));
  const representative = arrayValue(item, representativeCount, unique, context, provenance, depth);
  if (representative) addValue(context, provenance, "representative", "seeded-array", "valid", representative);
  if (schema.minItems !== undefined) {
    addSized("min-items", minimum, "valid");
    if (minimum > 0) addSized("below-min-items", minimum - 1, "invalid");
  }
  if (declaredMaximum !== undefined) {
    addSized("max-items", maximum, "valid");
    addSized("above-max-items", maximum + 1, "invalid");
  }

  const duplicateCount = Math.max(2, minimum);
  if (duplicateCount <= maximum && duplicateCount <= context.limits.maxArrayItems) {
    const duplicates = arrayValue(item, duplicateCount, false, context, provenance, depth);
    if (duplicates) addValue(context, provenance, "array-boundary", "duplicates", unique ? "invalid" : "valid", duplicates);
  }
  const uniqueCount = Math.max(2, minimum);
  if (uniqueCount <= maximum && uniqueCount <= context.limits.maxArrayItems) {
    const distinct = arrayValue(item, uniqueCount, true, context, provenance, depth);
    if (distinct) addValue(context, provenance, "array-boundary", "unique-items", "valid", distinct);
  }
  recurse(item, context, childProvenance(provenance, "items"), depth + 1);
}

function propertyEntries(schema: JsonObject, context: GenerationContext) {
  return boundedOwnEntries(schemaObject(schema.properties) ?? {}, context.limits.maxObjectProperties)
    .filter(([name]) => !unsafeSchemaKeys.has(name));
}

function objectFrom(
  entries: Array<[string, unknown]>,
  context: GenerationContext,
  provenance: GenerationProvenance,
  depth: number
): Record<string, unknown> {
  return Object.fromEntries(entries.map(([name, child]) => [
    name,
    representativeValue(
      schemaObject(child) ?? {},
      context,
      childProvenance(provenance, `properties.${name}`),
      depth + 1
    ),
  ]));
}

export function generateObjectValues(
  schema: JsonObject,
  context: GenerationContext,
  provenance: GenerationProvenance,
  depth: number,
  recurse: RecurseGenerator
): void {
  const entries = propertyEntries(schema, context);
  const rawRequired = Array.isArray(schema.required) ? schema.required : [];
  if (rawRequired.length > context.limits.maxObjectProperties) {
    addSkip(context, provenance, "max-object-properties", "Required properties exceed the configured limit.", "object-boundary");
    return;
  }
  const requiredNames = new Set(
    rawRequired
      .filter((name): name is string => typeof name === "string" && !unsafeSchemaKeys.has(name))
  );
  const requiredEntries = entries.filter(([name]) => requiredNames.has(name));
  const minimum = integerConstraint(schema, "minProperties", 0);
  const declaredMaximum = finiteNumber(schema.maxProperties);
  const maximum = declaredMaximum === undefined ? Number.MAX_SAFE_INTEGER : Math.floor(declaredMaximum);
  const additionalAllowed = schema.additionalProperties !== false;
  const requiredOnly = objectFrom(requiredEntries, context, provenance, depth);
  if (valueClearlyValid(requiredOnly, schema)) {
    addValue(context, provenance, "object-boundary", "required-only", "valid", requiredOnly);
  } else {
    addSkip(context, provenance, "unrepresentable-required-object", "Required properties could not form a valid bounded object.", "object-boundary", "required-only");
  }
  const withOptional = objectFrom(entries, context, provenance, depth);
  if (valueClearlyValid(withOptional, schema)) {
    addValue(context, provenance, "object-boundary", "with-optional", "valid", withOptional);
  }

  for (const name of requiredNames) {
    const missing = { ...requiredOnly };
    delete missing[name];
    addValue(context, provenance, "object-boundary", `omit-required-${name}`, "invalid", missing);
  }
  const additionalSchema = schemaObject(schema.additionalProperties);
  const additionalValue = additionalSchema
    ? representativeValue(additionalSchema, context, childProvenance(provenance, "additionalProperties"), depth + 1)
    : "value";
  const additional = { ...requiredOnly, extra_boundary_property: additionalValue };
  addValue(
    context,
    provenance,
    "object-boundary",
    "additional-property",
    valueClearlyValid(additional, schema) ? "valid" : "invalid",
    additional
  );

  const addCount = (variant: string, count: number, validity: "valid" | "invalid") => {
    if (count > context.limits.maxObjectProperties) {
      addSkip(context, provenance, "max-object-properties", `${variant} exceeds the configured property limit.`, "object-boundary", variant);
      return;
    }
    const selected = objectFrom(entries.slice(0, count), context, provenance, depth);
    let index = Object.keys(selected).length;
    while (index < count) {
      if (!additionalAllowed && validity === "valid") {
        addSkip(context, provenance, "unrepresentable-property-count", `${variant} requires forbidden additional properties.`, "object-boundary", variant);
        return;
      }
      if (additionalValue === undefined) {
        addSkip(context, provenance, "unrepresentable-additional-property", `${variant} needs an additional-property value that cannot be generated safely.`, "object-boundary", variant);
        return;
      }
      selected[`extra_${index}`] = additionalValue;
      index += 1;
    }
    const expected = validity === "invalid" || !valueClearlyValid(selected, schema) ? "invalid" : "valid";
    addValue(context, provenance, "object-boundary", variant, expected, selected);
  };
  if (schema.minProperties !== undefined) {
    addCount("min-properties", minimum, requiredNames.size <= minimum ? "valid" : "invalid");
  }
  if (declaredMaximum !== undefined) {
    addCount("max-properties", maximum, requiredNames.size <= maximum ? "valid" : "invalid");
    addCount("above-max-properties", maximum + 1, "invalid");
  }

  for (const [name, child] of entries) {
    recurse(child, context, childProvenance(provenance, `properties.${name}`), depth + 1);
  }
}
