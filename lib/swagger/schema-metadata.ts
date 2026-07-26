const MAX_DEPTH = 10;
const MAX_NODES = 2_000;
const MAX_PROPERTIES = 100;
const MAX_CHOICES = 20;
const MAX_TEXT = 2_000;
const MAX_SERIALIZED_CHARS = 24_000;

const UNSAFE_KEY = /^(?:__proto__|prototype|constructor)$/;
const SCALAR_KEYS = new Set([
  "type",
  "format",
  "title",
  "description",
  "nullable",
  "readOnly",
  "writeOnly",
  "deprecated",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minLength",
  "maxLength",
  "pattern",
  "minItems",
  "maxItems",
  "uniqueItems",
  "minProperties",
  "maxProperties",
  "additionalProperties",
  "default",
  "const",
  "example",
  "enum",
]);

type JsonObject = Record<string, unknown>;

export type SchemaMetadataOptions = {
  resolveLocalRef: (reference: string) => unknown;
  onWarning?: (warning: string) => void;
};

function object(value: unknown): JsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonObject
    : undefined;
}

function boundedScalar(value: unknown): unknown {
  if (typeof value === "string") return value.slice(0, MAX_TEXT);
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "boolean" || value === null) return value;
  if (Array.isArray(value)) {
    return value.slice(0, MAX_CHOICES).flatMap((item) => {
      const bounded = boundedScalar(item);
      return bounded === undefined ? [] : [bounded];
    });
  }
  return undefined;
}

function visit(
  input: unknown,
  options: SchemaMetadataOptions,
  budget: { nodes: number },
  depth: number,
  references: Set<string>
): unknown {
  budget.nodes += 1;
  if (budget.nodes > MAX_NODES || depth > MAX_DEPTH) {
    options.onWarning?.("Schema metadata was bounded for safe test generation.");
    return undefined;
  }
  const raw = object(input);
  if (!raw) return boundedScalar(input);

  let schema = raw;
  const reference = typeof raw.$ref === "string" ? raw.$ref : undefined;
  if (reference) {
    if (!reference.startsWith("#/") || references.has(reference)) {
      options.onWarning?.("A recursive or external schema reference was omitted from test metadata.");
      return undefined;
    }
    const target = object(options.resolveLocalRef(reference));
    if (!target) {
      options.onWarning?.(`Schema reference ${reference} could not be preserved.`);
      return undefined;
    }
    references = new Set(references).add(reference);
    schema = Object.fromEntries([
      ...Object.entries(target),
      ...Object.entries(raw).filter(([key]) => key !== "$ref"),
    ]);
  }

  const output: Array<[string, unknown]> = [];
  for (const key of SCALAR_KEYS) {
    if (!(key in schema)) continue;
    const value = key === "additionalProperties" && object(schema[key])
      ? visit(schema[key], options, budget, depth + 1, references)
      : boundedScalar(schema[key]);
    if (value !== undefined) output.push([key, value]);
  }
  const required = Array.isArray(schema.required)
    ? schema.required.filter((value): value is string =>
        typeof value === "string" && !UNSAFE_KEY.test(value)
      ).slice(0, MAX_PROPERTIES)
    : [];
  if (required.length > 0) output.push(["required", required]);

  const properties = object(schema.properties);
  if (properties) {
    const entries = Object.entries(properties)
      .filter(([key]) => !UNSAFE_KEY.test(key))
      .slice(0, MAX_PROPERTIES)
      .flatMap(([key, value]) => {
        const child = visit(value, options, budget, depth + 1, references);
        return child === undefined ? [] : [[key, child] as [string, unknown]];
      });
    if (entries.length > 0) output.push(["properties", Object.fromEntries(entries)]);
  }
  if (schema.items !== undefined) {
    const items = visit(schema.items, options, budget, depth + 1, references);
    if (items !== undefined) output.push(["items", items]);
  }
  for (const key of ["oneOf", "anyOf", "allOf"] as const) {
    if (!Array.isArray(schema[key])) continue;
    const choices = schema[key].slice(0, MAX_CHOICES).flatMap((choice) => {
      const value = visit(choice, options, budget, depth + 1, references);
      return value === undefined ? [] : [value];
    });
    if (choices.length > 0) output.push([key, choices]);
  }
  return Object.fromEntries(output);
}

export function extractBoundedSchemaMetadata(
  input: unknown,
  options: SchemaMetadataOptions
): unknown | undefined {
  const schema = visit(input, options, { nodes: 0 }, 0, new Set());
  if (schema === undefined) return undefined;
  if (JSON.stringify(schema).length > MAX_SERIALIZED_CHARS) {
    options.onWarning?.("Schema metadata exceeded the per-definition storage limit and was omitted.");
    return undefined;
  }
  return schema;
}
