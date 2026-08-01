import { OpenApiImportError, type ParsedOperation, type ParsedSpec } from "@/lib/swagger/types";
import { stableHash } from "@/lib/swagger/hash";
import { compareCodeUnits } from "@/lib/testing/deterministic-order";

/**
 * GraphQL schemas, read as testable operations.
 *
 * GraphQL is HTTP underneath — one endpoint, a POST, a JSON body with `query`
 * and `variables` — which is why it fits here at all and why WebSocket and gRPC
 * do not. Everything the runner already does (assertions, mutations, workflows,
 * the diff, the mock) works on it unchanged once each root field is presented
 * as an operation.
 *
 * A hand-written SDL reader rather than a dependency: this needs type and field
 * shapes, not execution, validation, or a full parser. Directives, unions,
 * interfaces, and custom scalars are read shallowly and reported rather than
 * silently mishandled.
 */

const MAX_FILE_BYTES = 2_097_152;
const MAX_FIELDS = 300;

export type GraphQlOperationKind = "query" | "mutation" | "subscription";

export type GraphQlArgument = {
  name: string;
  type: string;
  required: boolean;
};

export type GraphQlField = {
  kind: GraphQlOperationKind;
  name: string;
  returnType: string;
  arguments: GraphQlArgument[];
};

export type ParsedGraphQl = {
  sourceId: string;
  sourceHash: string;
  fields: GraphQlField[];
  /** Object type names, so a selection set can be suggested. */
  types: Array<{ name: string; fields: Array<{ name: string; type: string }> }>;
  warnings: string[];
};

const COMMENTS = /#[^\n]*/g;
const DESCRIPTIONS = /"""[\s\S]*?"""/g;
/**
 * Body matching allows one level of nesting, so an input default such as
 * `filter: Filter = {live: true}` does not swallow the rest of the block.
 * Requiring a newline before the closing brace, as an earlier version did,
 * silently skipped every single-line type declaration.
 */
const TYPE_BLOCK =
  /\b(type|input|interface)\s+([A-Za-z_][\w]*)[^{]*\{((?:[^{}]|\{[^{}]*\})*)\}/g;
const SCHEMA_BLOCK = /\bschema\s*\{((?:[^{}]|\{[^{}]*\})*)\}/;
/** A field per line, or the single-field form written inline. */
const FIELD_LINE =
  /(?:^|\n)\s*([A-Za-z_][\w]*)\s*(\(([^)]*)\))?\s*:\s*([^\n{}]+?)\s*(?=\n|$)/g;
const ARGUMENT = /([A-Za-z_][\w]*)\s*:\s*([^,=]+?)(?:\s*=\s*[^,]+)?(?:,|$)/g;

function scalarType(value: string): string {
  return value.trim().replace(/\s+/g, "");
}

function parseArguments(raw: string | undefined): GraphQlArgument[] {
  if (!raw?.trim()) return [];
  const args: GraphQlArgument[] = [];
  for (const [, name, type] of raw.matchAll(ARGUMENT)) {
    const normalized = scalarType(type);
    args.push({
      name,
      type: normalized,
      // A trailing `!` is GraphQL's non-null marker, which is exactly the
      // "required" the rest of this tool means.
      required: normalized.endsWith("!"),
    });
  }
  return args;
}

/** Root type names, honouring a custom `schema { query: X }` block. */
function rootTypeNames(source: string): Record<GraphQlOperationKind, string> {
  const defaults: Record<GraphQlOperationKind, string> = {
    query: "Query",
    mutation: "Mutation",
    subscription: "Subscription",
  };
  const block = SCHEMA_BLOCK.exec(source)?.[1];
  if (!block) return defaults;
  for (const kind of ["query", "mutation", "subscription"] as GraphQlOperationKind[]) {
    const match = new RegExp(`${kind}\\s*:\\s*([A-Za-z_][\\w]*)`).exec(block);
    if (match) defaults[kind] = match[1];
  }
  return defaults;
}

export function parseGraphQlSchema(text: string): ParsedGraphQl {
  if (new TextEncoder().encode(text).byteLength > MAX_FILE_BYTES) {
    throw new OpenApiImportError("The schema is larger than 2 MB.", "limit-exceeded");
  }
  const source = text.replace(DESCRIPTIONS, "").replace(COMMENTS, "");
  const warnings: string[] = [];
  const roots = rootTypeNames(source);
  const rootByName = new Map<string, GraphQlOperationKind>(
    (Object.entries(roots) as Array<[GraphQlOperationKind, string]>).map(([kind, name]) => [
      name,
      kind,
    ])
  );

  const fields: GraphQlField[] = [];
  const types: ParsedGraphQl["types"] = [];

  for (const [, blockKind, name, body] of source.matchAll(TYPE_BLOCK)) {
    const rootKind = rootByName.get(name);
    const parsedFields: Array<{ name: string; type: string }> = [];

    FIELD_LINE.lastIndex = 0;
    for (const [, fieldName, , rawArgs, returnType] of body.matchAll(FIELD_LINE)) {
      const type = scalarType(returnType);
      parsedFields.push({ name: fieldName, type });
      if (!rootKind || fields.length >= MAX_FIELDS) continue;
      fields.push({
        kind: rootKind,
        name: fieldName,
        returnType: type,
        arguments: parseArguments(rawArgs),
      });
    }

    if (blockKind !== "input" && !rootKind) {
      types.push({ name, fields: parsedFields });
    }
  }

  if (fields.length === 0) {
    throw new OpenApiImportError(
      "The schema declares no Query, Mutation, or Subscription fields.",
      "empty-spec"
    );
  }
  if (fields.some((field) => field.kind === "subscription")) {
    warnings.push(
      "Subscriptions are listed but cannot be executed — they need a WebSocket transport this tool does not speak."
    );
  }
  if (/\b(union|interface)\s+/.test(source)) {
    warnings.push(
      "Unions and interfaces are read shallowly. A generated selection set may need editing before it runs."
    );
  }

  return {
    sourceId: `graphql-${stableHash(source)}`,
    sourceHash: stableHash(text),
    fields: fields.sort(
      (left, right) =>
        compareCodeUnits(left.kind, right.kind) || compareCodeUnits(left.name, right.name)
    ),
    types,
    warnings,
  };
}

const SCALARS = new Set(["Int", "Float", "String", "Boolean", "ID"]);

function baseTypeName(type: string): string {
  return type.replace(/[[\]!]/g, "");
}

/**
 * A minimal selection set for a field's return type.
 *
 * GraphQL rejects a query that selects nothing from an object type, so a
 * generated operation without one is not merely thin — it does not run. Scalar
 * leaves only, one level deep: guessing at nested selections produces queries
 * that are large, slow, and usually wrong.
 */
export function selectionSetFor(
  returnType: string,
  types: ParsedGraphQl["types"]
): string {
  const name = baseTypeName(returnType);
  if (SCALARS.has(name)) return "";
  const type = types.find((entry) => entry.name === name);
  if (!type) return "";
  const scalars = type.fields
    .filter((field) => SCALARS.has(baseTypeName(field.type)))
    .map((field) => field.name);
  if (scalars.length === 0) return "";
  return ` { ${scalars.join(" ")} }`;
}

export function buildOperationDocument(
  field: GraphQlField,
  types: ParsedGraphQl["types"]
): string {
  const variables = field.arguments
    .map((argument) => `$${argument.name}: ${argument.type}`)
    .join(", ");
  const args = field.arguments
    .map((argument) => `${argument.name}: $${argument.name}`)
    .join(", ");
  const selection = selectionSetFor(field.returnType, types);
  const header = variables ? `${field.kind} (${variables})` : field.kind;
  const call = args ? `${field.name}(${args})` : field.name;
  return `${header} { ${call}${selection} }`;
}

/**
 * Presents GraphQL fields as operations the rest of the app understands.
 *
 * Every field becomes a POST to the same path, because that is exactly what
 * GraphQL is on the wire. The documented 200 response reflects the other thing
 * that surprises people: **GraphQL returns 200 with an `errors` array**, so a
 * status assertion alone proves nothing and the schema says so.
 */
export function graphQlAsSpec(parsed: ParsedGraphQl, path = "/graphql"): ParsedSpec {
  const operations: ParsedOperation[] = parsed.fields.map((field) => ({
    key: `${field.kind}:${field.name}`,
    method: "POST",
    path,
    operationId: field.name,
    summary: `${field.kind} ${field.name}`,
    tag: field.kind,
    serverUrls: [],
    bodyTemplate: JSON.stringify(
      {
        query: buildOperationDocument(field, parsed.types),
        variables: Object.fromEntries(
          field.arguments.map((argument) => [argument.name, null])
        ),
      },
      null,
      2
    ),
    requestContentType: "application/json",
    pathParams: {},
    queryParams: [],
    parameterDefinitions: [],
    headers: {},
    requestBodyDefinition: {
      required: true,
      contentType: "application/json",
      schema: {
        type: "object",
        required: ["query"],
        properties: {
          query: { type: "string" },
          variables: { type: "object" },
          operationName: { type: "string" },
        },
      },
    },
    responses: [
      {
        status: "200",
        description:
          "GraphQL responds 200 even when the operation failed. Assert on `errors` being absent, not on the status alone.",
        contentType: "application/json",
        schema: {
          type: "object",
          properties: {
            data: { type: "object" },
            errors: {
              type: "array",
              items: {
                type: "object",
                properties: { message: { type: "string" } },
              },
            },
          },
        },
      },
    ],
    auth: [],
    warnings:
      field.kind === "subscription"
        ? ["Subscriptions cannot be executed over HTTP; this is documentation only."]
        : [],
  }));

  return {
    sourceId: parsed.sourceId,
    sourceHash: parsed.sourceHash,
    title: "GraphQL schema",
    version: "0.0.0",
    baseUrls: [],
    operations,
    warnings: parsed.warnings,
  };
}
