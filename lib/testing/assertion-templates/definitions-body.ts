import { defineTemplate, input } from "./internal";

const objectOrArrayInput = input({
  key: "valueType",
  label: "Envelope value type",
  description: "Choose whether the envelope member must contain an object or an array.",
  kind: "value-type",
  required: false,
  defaultValue: "object",
  options: ["object", "array"],
});

function pathInput(
  defaultValue: string,
  label = "Body path",
  description = "JSON body path evaluated by the assertion."
) {
  return input({
    key: "path", label, description, kind: "body-path",
    required: false, defaultValue,
  });
}

export const BODY_ASSERTION_TEMPLATES = [
  defineTemplate({
    id: "collection.unique-items",
    category: "collection",
    title: "Collection items are unique",
    description: "Reject duplicate members in a bounded JSON collection.",
    assertionKind: "array-unique",
    inputs: [pathInput("data.items", "Collection path")],
    build: ({ path }) => ({ path: path as string }),
  }),
  defineTemplate({
    id: "envelope.error-code",
    category: "envelope",
    title: "Error code is a string",
    description: "Require a structured string code in an error envelope.",
    assertionKind: "body-path-type",
    inputs: [pathInput("error.code", "Error code path")],
    build: ({ path }) => ({ path: path as string, valueType: "string" }),
  }),
  defineTemplate({
    id: "envelope.error-message",
    category: "envelope",
    title: "Error message is a string",
    description: "Require a human-readable string message in an error envelope.",
    assertionKind: "body-path-type",
    inputs: [pathInput("error.message", "Error message path")],
    build: ({ path }) => ({ path: path as string, valueType: "string" }),
  }),
  defineTemplate({
    id: "envelope.error-object",
    category: "envelope",
    title: "Error envelope is an object",
    description: "Require the configured error envelope member to be an object.",
    assertionKind: "body-path-type",
    inputs: [pathInput("error", "Error envelope path")],
    build: ({ path }) => ({ path: path as string, valueType: "object" }),
  }),
  defineTemplate({
    id: "envelope.success-data",
    category: "envelope",
    title: "Success envelope has data",
    description: "Require a configured success envelope member with a selectable structural type.",
    assertionKind: "body-path-type",
    inputs: [pathInput("data", "Success data path"), objectOrArrayInput],
    build: ({ path, valueType }) => ({
      path: path as string,
      valueType: valueType as "object" | "array",
    }),
  }),
  defineTemplate({
    id: "pagination.items",
    category: "pagination",
    title: "Pagination items are an array",
    description: "Require the paginated item collection to be represented as an array.",
    assertionKind: "body-path-type",
    inputs: [pathInput("data.items", "Items path")],
    build: ({ path }) => ({ path: path as string, valueType: "array" }),
  }),
  defineTemplate({
    id: "pagination.items-bounded",
    category: "pagination",
    title: "Pagination page size is bounded",
    description: "Limit the number of returned items in one page.",
    assertionKind: "array-length",
    inputs: [
      pathInput("data.items", "Items path"),
      input({
        key: "maxItems", label: "Maximum items",
        description: "Largest accepted number of items in the page.",
        kind: "integer", required: true, minimum: 0, maximum: 10_000,
      }),
    ],
    build: ({ path, maxItems }) => ({ path: path as string, max: maxItems as number }),
  }),
  ...[
    ["pagination.page-number", "Page number is an integer", "meta.page"],
    ["pagination.page-size", "Page size is an integer", "meta.pageSize"],
    ["pagination.total-count", "Total count is an integer", "meta.total"],
    ["pagination.total-pages", "Total pages is an integer", "meta.totalPages"],
  ].map(([id, title, defaultPath]) => defineTemplate({
    id,
    category: "pagination",
    title,
    description: "Require the configured pagination metadata member to be an integer.",
    assertionKind: "body-path-type",
    inputs: [pathInput(defaultPath, "Metadata path")],
    build: ({ path }) => ({ path: path as string, valueType: "integer" }),
  })),
  defineTemplate({
    id: "protocol.json-body",
    category: "protocol",
    title: "JSON body has the expected root type",
    description: "Require the response body root to be an object or array.",
    assertionKind: "body-path-type",
    inputs: [pathInput("$", "Root path"), objectOrArrayInput],
    build: ({ path, valueType }) => ({
      path: path as string,
      valueType: valueType as "object" | "array",
    }),
  }),
  defineTemplate({
    id: "resource.identifier-format",
    category: "resource",
    title: "Resource identifier matches a safe pattern",
    description: "Validate a resource identifier with the bounded regular-expression engine.",
    assertionKind: "string-regex",
    inputs: [
      pathInput("data.id", "Identifier path"),
      input({
        key: "pattern", label: "Identifier pattern",
        description: "Bounded regular expression used for the identifier string.",
        kind: "regex", required: true,
      }),
    ],
    build: ({ path, pattern }) => ({ path: path as string, pattern: pattern as string }),
  }),
  defineTemplate({
    id: "resource.identifier-type",
    category: "resource",
    title: "Resource identifier is a string",
    description: "Require the common resource identifier member to be a string.",
    assertionKind: "body-path-type",
    inputs: [pathInput("data.id", "Identifier path")],
    build: ({ path }) => ({ path: path as string, valueType: "string" }),
  }),
  defineTemplate({
    id: "resource.type-field",
    category: "resource",
    title: "Resource type is a string",
    description: "Require the common resource type discriminator to be a string.",
    assertionKind: "body-path-type",
    inputs: [pathInput("data.type", "Type field path")],
    build: ({ path }) => ({ path: path as string, valueType: "string" }),
  }),
  defineTemplate({
    id: "temporal.freshness",
    category: "temporal",
    title: "Timestamp is fresh",
    description: "Bound timestamp age against the deterministic run clock.",
    assertionKind: "date-freshness",
    inputs: [
      pathInput("data.updatedAt", "Timestamp path"),
      input({
        key: "maxAgeMs", label: "Maximum age (ms)",
        description: "Largest accepted timestamp age in milliseconds.",
        kind: "integer", required: true, minimum: 0, maximum: 2_592_000_000,
      }),
      input({
        key: "allowFutureMs", label: "Future tolerance (ms)",
        description: "Optional clock-skew tolerance in milliseconds.",
        kind: "integer", required: false, defaultValue: 0,
        minimum: 0, maximum: 86_400_000,
      }),
    ],
    build: ({ path, maxAgeMs, allowFutureMs }) => ({
      path: path as string,
      maxAgeMs: maxAgeMs as number,
      allowFutureMs: allowFutureMs as number,
    }),
  }),
] as const;
