import { seededInteger, seededText } from "./deterministic";
import type { GenerationContext } from "./generation-context";
import type { GenerationProvenance } from "./types";

export type JsonObject = Record<string, unknown>;
export const unsafeSchemaKeys = new Set(["__proto__", "prototype", "constructor"]);

export function schemaObject(value: unknown): JsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonObject
    : undefined;
}

export function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function numberConstraint(schema: JsonObject, key: string): number | undefined {
  return finiteNumber(schema[key]);
}

export function schemaType(schema: JsonObject): string | undefined {
  if (typeof schema.type === "string") return schema.type;
  if (Array.isArray(schema.type)) {
    return schema.type.find((item): item is string => typeof item === "string" && item !== "null");
  }
  if (schemaObject(schema.properties)) return "object";
  if (schema.items !== undefined) return "array";
  if (schema.const !== undefined) {
    if (Array.isArray(schema.const)) return "array";
    if (schema.const === null) return "null";
    return typeof schema.const;
  }
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    const value = schema.enum[0];
    if (Array.isArray(value)) return "array";
    if (value === null) return "null";
    return typeof value;
  }
  return undefined;
}

export function childProvenance(
  provenance: GenerationProvenance,
  segment: string
): GenerationProvenance {
  return { ...provenance, schemaPath: `${provenance.schemaPath}.${segment}` };
}

export function boundedOwnEntries(
  value: JsonObject,
  maximum: number
): Array<[string, unknown]> {
  const entries: Array<[string, unknown]> = [];
  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue;
    if (entries.length >= maximum) break;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !("value" in descriptor)) continue;
    entries.push([key, descriptor.value]);
  }
  return entries;
}

function boundedLength(schema: JsonObject, context: GenerationContext): number {
  const minimum = Math.max(0, Math.floor(finiteNumber(schema.minLength) ?? 1));
  const maximum = Math.max(minimum, Math.floor(finiteNumber(schema.maxLength) ?? 12));
  return Math.min(maximum, context.limits.maxTextLength, Math.max(minimum, 6));
}

export function representativeValue(
  schema: JsonObject,
  context: GenerationContext,
  provenance: GenerationProvenance,
  depth: number
): unknown {
  if (schema.const !== undefined) return schema.const;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];
  const type = schemaType(schema);
  const identity = JSON.stringify(provenance);
  if (type === "string") {
    return seededText(context.seed, identity, boundedLength(schema, context));
  }
  if (type === "integer" || type === "number") {
    const minimum = numberConstraint(schema, "minimum")
      ?? numberConstraint(schema, "exclusiveMinimum")
      ?? 0;
    const maximum = numberConstraint(schema, "maximum")
      ?? numberConstraint(schema, "exclusiveMaximum")
      ?? minimum + 100;
    const multiple = numberConstraint(schema, "multipleOf");
    let value = multiple
      ? Math.ceil(minimum / multiple) * multiple
      : minimum + seededInteger(context.seed, identity, Math.max(1, Math.floor(maximum - minimum + 1)));
    if (numberConstraint(schema, "exclusiveMinimum") !== undefined && value <= minimum) {
      value += multiple ?? (type === "integer" ? 1 : 0.5);
    }
    return type === "integer" ? Math.ceil(value) : value;
  }
  if (type === "boolean") return seededInteger(context.seed, identity, 2) === 1;
  if (type === "null") return null;
  if (type === "array") {
    const item = schemaObject(schema.items);
    if (!item || depth >= context.limits.maxDepth) return [];
    return [representativeValue(item, context, childProvenance(provenance, "items"), depth + 1)];
  }
  if (type === "object") {
    if (depth >= context.limits.maxDepth) return {};
    const properties = schemaObject(schema.properties) ?? {};
    const required = new Set(Array.isArray(schema.required) ? schema.required : []);
    return Object.fromEntries(
      boundedOwnEntries(properties, context.limits.maxObjectProperties)
        .filter(([name]) => !unsafeSchemaKeys.has(name) && required.has(name))
        .map(([name, child]) => [
          name,
          representativeValue(
            schemaObject(child) ?? {},
            context,
            childProvenance(provenance, `properties.${name}`),
            depth + 1
          ),
        ])
    );
  }
  return undefined;
}
