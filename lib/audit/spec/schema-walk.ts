/** Bounded walk over a JSON schema, reporting weak constraints. */

export type SchemaIssue = {
  path: string;
  kind: "unbounded-string" | "unbounded-number" | "unbounded-array" | "open-object";
};

type Schema = Record<string, unknown>;

const isSchema = (value: unknown): value is Schema =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Formats and shapes that already bound a string. */
function stringIsBounded(schema: Schema): boolean {
  return (
    typeof schema.maxLength === "number" ||
    Array.isArray(schema.enum) ||
    schema.const !== undefined ||
    typeof schema.pattern === "string" ||
    ["uuid", "date", "date-time", "email", "uri", "ipv4", "ipv6", "byte", "time"].includes(String(schema.format ?? ""))
  );
}

export function walkSchema(schema: unknown, path = "body", depth = 0, issues: SchemaIssue[] = []): SchemaIssue[] {
  if (!isSchema(schema) || depth > 6 || issues.length > 50) return issues;
  for (const key of ["allOf", "oneOf", "anyOf"]) {
    const variants = schema[key];
    if (Array.isArray(variants)) variants.forEach((variant) => walkSchema(variant, path, depth + 1, issues));
  }
  const type = Array.isArray(schema.type) ? schema.type.find((entry) => entry !== "null") : schema.type;
  if (type === "string" && !stringIsBounded(schema)) issues.push({ path, kind: "unbounded-string" });
  if ((type === "integer" || type === "number") && typeof schema.maximum !== "number" && typeof schema.exclusiveMaximum !== "number" && !Array.isArray(schema.enum)) {
    issues.push({ path, kind: "unbounded-number" });
  }
  if (type === "array") {
    if (typeof schema.maxItems !== "number") issues.push({ path, kind: "unbounded-array" });
    walkSchema(schema.items, `${path}[]`, depth + 1, issues);
  }
  if (type === "object" || isSchema(schema.properties)) {
    if (schema.additionalProperties !== false && isSchema(schema.properties)) issues.push({ path, kind: "open-object" });
    if (isSchema(schema.properties)) {
      for (const [name, child] of Object.entries(schema.properties)) walkSchema(child, `${path}.${name}`, depth + 1, issues);
    }
  }
  return issues;
}
