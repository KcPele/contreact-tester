import { seededInteger, seededText } from "@/lib/testing/generation/deterministic";

/**
 * Produces one representative instance of a JSON Schema for mocking.
 *
 * Distinct from `lib/testing/generation/schema-values.ts`, which enumerates
 * boundary and invalid candidates for test generation. A mock needs exactly one
 * plausible, valid value per schema, and the same value every time so a mocked
 * PR gate is reproducible.
 *
 * A declared `example` always wins over synthesis.
 */

export type ExampleLimits = {
  maxDepth: number;
  maxNodes: number;
  maxArrayItems: number;
  maxObjectProperties: number;
};

export const DEFAULT_EXAMPLE_LIMITS: ExampleLimits = {
  maxDepth: 8,
  maxNodes: 500,
  maxArrayItems: 2,
  maxObjectProperties: 40,
};

type Schema = Record<string, unknown>;

type ExampleState = {
  seed: string;
  limits: ExampleLimits;
  nodes: number;
  ancestors: Set<Schema>;
};

function asSchema(value: unknown): Schema | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Schema)
    : undefined;
}

function firstType(schema: Schema): string | undefined {
  const type = schema.type;
  if (typeof type === "string") return type;
  if (Array.isArray(type)) {
    const named = type.find((entry) => typeof entry === "string" && entry !== "null");
    if (typeof named === "string") return named;
    return "null";
  }
  return undefined;
}

function formatValue(format: unknown, seed: string, path: string): string | undefined {
  switch (format) {
    case "date-time":
      return "2026-01-01T00:00:00.000Z";
    case "date":
      return "2026-01-01";
    case "time":
      return "00:00:00";
    case "email":
      return `user${seededInteger(seed, path, 1_000)}@example.test`;
    case "hostname":
      return "example.test";
    case "uri":
    case "url":
      return "https://example.test/resource";
    case "uuid": {
      const hex = (offset: number, length: number) =>
        seededText(seed, `${path}:${offset}`, length)
          .toLowerCase()
          .replace(/[^0-9a-f]/g, "0");
      return `${hex(0, 8)}-${hex(1, 4)}-4${hex(2, 3)}-8${hex(3, 3)}-${hex(4, 12)}`;
    }
    case "ipv4":
      return "192.0.2.1";
    default:
      return undefined;
  }
}

function stringExample(schema: Schema, state: ExampleState, path: string): string {
  const formatted = formatValue(schema.format, state.seed, path);
  if (formatted !== undefined) return formatted;
  const pattern = typeof schema.pattern === "string" ? schema.pattern : undefined;
  // A regex-constrained string cannot be synthesised safely; echo the pattern so
  // the consumer sees why the value looks unusual instead of a silent mismatch.
  if (pattern) return pattern.replace(/[^\w\s-]/g, "").slice(0, 24) || "value";
  const minimum = typeof schema.minLength === "number" ? schema.minLength : 0;
  const maximum = typeof schema.maxLength === "number" ? schema.maxLength : 12;
  const length = Math.max(minimum, Math.min(maximum, 8));
  return seededText(state.seed, path, Math.max(1, length));
}

function numberExample(schema: Schema, state: ExampleState, path: string, integer: boolean): number {
  const minimum = typeof schema.minimum === "number" ? schema.minimum : undefined;
  const maximum = typeof schema.maximum === "number" ? schema.maximum : undefined;
  if (minimum !== undefined && maximum !== undefined && maximum >= minimum) {
    const span = Math.floor(maximum - minimum) || 1;
    const value = minimum + seededInteger(state.seed, path, span + 1);
    return integer ? Math.round(value) : value;
  }
  if (minimum !== undefined) return integer ? Math.ceil(minimum) : minimum;
  if (maximum !== undefined) return integer ? Math.floor(maximum) : maximum;
  const base = seededInteger(state.seed, path, 100);
  return integer ? base : base + 0.5;
}

function build(input: unknown, state: ExampleState, path: string, depth: number): unknown {
  const schema = asSchema(input);
  if (!schema) return null;
  if (depth > state.limits.maxDepth || state.nodes >= state.limits.maxNodes) return null;
  if (state.ancestors.has(schema)) return null;
  state.nodes += 1;

  if (schema.example !== undefined) return schema.example;
  if (schema.default !== undefined) return schema.default;
  if (schema.const !== undefined) return schema.const;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return schema.enum[seededInteger(state.seed, path, schema.enum.length)];
  }

  for (const key of ["allOf", "anyOf", "oneOf"] as const) {
    const branches = schema[key];
    if (Array.isArray(branches) && branches.length > 0) {
      state.ancestors.add(schema);
      const merged = key === "allOf"
        ? branches.reduce<Record<string, unknown>>((accumulator, branch) => {
            const value = build(branch, state, `${path}.${key}`, depth + 1);
            return value && typeof value === "object" && !Array.isArray(value)
              ? { ...accumulator, ...(value as Record<string, unknown>) }
              : accumulator;
          }, {})
        : build(branches[0], state, `${path}.${key}`, depth + 1);
      state.ancestors.delete(schema);
      return merged;
    }
  }

  const declaredType = firstType(schema)
    ?? (schema.properties ? "object" : schema.items ? "array" : undefined);
  if (declaredType === undefined) {
    // An empty or untyped schema documents nothing. Inventing a value here
    // would put convincing nonsense in a response body, so say nothing instead.
    return null;
  }

  state.ancestors.add(schema);
  try {
    switch (declaredType) {
      case "object": {
        const properties = asSchema(schema.properties) ?? {};
        const required = Array.isArray(schema.required)
          ? schema.required.filter((entry): entry is string => typeof entry === "string")
          : [];
        const names = Object.keys(properties).slice(0, state.limits.maxObjectProperties);
        const selected = required.length > 0
          ? names.filter((name) => required.includes(name))
          : names;
        const result: Record<string, unknown> = {};
        for (const name of selected) {
          result[name] = build(properties[name], state, `${path}.${name}`, depth + 1);
        }
        return result;
      }
      case "array": {
        const minimum = typeof schema.minItems === "number" ? schema.minItems : 1;
        const count = Math.max(0, Math.min(state.limits.maxArrayItems, minimum || 1));
        const items = schema.items;
        return Array.from({ length: count }, (_unused, index) =>
          build(items, state, `${path}[${index}]`, depth + 1)
        );
      }
      case "integer":
        return numberExample(schema, state, path, true);
      case "number":
        return numberExample(schema, state, path, false);
      case "boolean":
        return seededInteger(state.seed, path, 2) === 1;
      case "null":
        return null;
      default:
        return stringExample(schema, state, path);
    }
  } finally {
    state.ancestors.delete(schema);
  }
}

/** Deterministic for a given `(schema, seed)` pair. */
export function schemaExample(
  schema: unknown,
  options: { seed?: string; limits?: Partial<ExampleLimits> } = {}
): unknown {
  const state: ExampleState = {
    seed: options.seed ?? "mock",
    limits: { ...DEFAULT_EXAMPLE_LIMITS, ...options.limits },
    nodes: 0,
    ancestors: new Set(),
  };
  return build(schema, state, "$", 0);
}
