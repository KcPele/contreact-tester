import type {
  AnyAssertionKind,
  DeclarativeApiAssertion,
  JsonValue,
} from "@/lib/testing/types";

export type AssertionFieldInput =
  | "boolean"
  | "body-type"
  | "cookie-attribute"
  | "json"
  | "number"
  | "payload-operator"
  | "regex-flags"
  | "status-class"
  | "statuses"
  | "text";

export type AssertionEditorField = {
  key: string;
  label: string;
  input: AssertionFieldInput;
  placeholder?: string;
  optional?: boolean;
  visibleWhen?: { key: string; equals: unknown } | { key: string; notEquals: unknown };
};

export type AssertionEditorDefinition = {
  label: string;
  group: "Status" | "Headers & cookies" | "Body" | "Collections" | "Dates" | "Performance";
  fields: readonly AssertionEditorField[];
  defaultConfig: Record<string, unknown>;
};

const path = { key: "path", label: "Body path", input: "text", placeholder: "data.items.0.id" } as const;
const valueText = { key: "value", label: "Expected value", input: "text" } as const;
const valueJson = { key: "value", label: "Expected JSON value", input: "json" } as const;
const valueNumber = { key: "value", label: "Value", input: "number" } as const;
const headerName = { key: "name", label: "Header name", input: "text", placeholder: "content-type" } as const;
const caseSensitive = { key: "caseSensitive", label: "Case sensitive", input: "boolean", optional: true } as const;
const flags = { key: "flags", label: "Regex flags", input: "regex-flags", optional: true } as const;
const pattern = { key: "pattern", label: "Safe regular expression", input: "text", placeholder: "^[a-z]+$" } as const;
const min = { key: "min", label: "Minimum", input: "number", optional: true } as const;
const max = { key: "max", label: "Maximum", input: "number", optional: true } as const;

function definition(
  label: string,
  group: AssertionEditorDefinition["group"],
  defaultConfig: Record<string, unknown>,
  ...fields: AssertionEditorField[]
): AssertionEditorDefinition {
  return { label, group, defaultConfig, fields };
}

export const ASSERTION_EDITOR_CATALOGUE = {
  "status-equals": definition("Status equals", "Status", { status: 200 },
    { key: "status", label: "HTTP status", input: "number" }),
  "status-in": definition("Status is one of", "Status", { statuses: [200, 201] },
    { key: "statuses", label: "Allowed statuses", input: "statuses", placeholder: "200, 201, 204" }),
  "status-class": definition("Status class", "Status", { class: 2 },
    { key: "class", label: "HTTP class", input: "status-class" }),
  "status-between": definition("Status in range", "Status", { min: 200, max: 299 }, min, max),
  "status-not": definition("Status is not", "Status", { statuses: [500, 501, 502, 503, 504] },
    { key: "statuses", label: "Forbidden statuses", input: "statuses" }),
  "header-exists": definition("Header exists", "Headers & cookies", { name: "content-type" }, headerName),
  "header-missing": definition("Header is missing", "Headers & cookies", { name: "x-debug" }, headerName),
  "header-equals": definition("Header equals", "Headers & cookies", { name: "content-type", value: "application/json" }, headerName, valueText),
  "header-contains": definition("Header contains", "Headers & cookies", { name: "cache-control", value: "no-store", caseSensitive: false }, headerName, valueText, caseSensitive),
  "header-regex": definition("Header matches regex", "Headers & cookies", { name: "etag", pattern: ".+", flags: "" }, headerName, pattern, flags),
  "content-type": definition("Content type", "Headers & cookies", { mediaType: "application/json" },
    { key: "mediaType", label: "Media type", input: "text", placeholder: "application/json" }),
  "cookie-exists": definition("Cookie exists", "Headers & cookies", { name: "session" },
    { key: "name", label: "Cookie name", input: "text" }),
  "cookie-attribute": definition("Cookie attribute", "Headers & cookies", { name: "session", attribute: "secure", value: true },
    { key: "name", label: "Cookie name", input: "text" },
    { key: "attribute", label: "Attribute", input: "cookie-attribute" },
    { key: "value", label: "Expected value (JSON)", input: "json", optional: true }),
  "body-path-exists": definition("Body path exists", "Body", { path: "data" }, path),
  "body-path-missing": definition("Body path is missing", "Body", { path: "error" }, path),
  "body-path-equals": definition("Body path equals", "Body", { path: "status", value: true }, path, valueJson),
  "body-path-not-equals": definition("Body path does not equal", "Body", { path: "status", value: false }, path, valueJson),
  "body-path-contains": definition("Body path contains", "Body", { path: "message", value: "success" }, path, valueJson),
  "body-path-type": definition("Body path type", "Body", { path: "data", valueType: "object" }, path,
    { key: "valueType", label: "Expected type", input: "body-type" }),
  "body-schema": definition("Body matches JSON Schema", "Body", { schema: { type: "object" } },
    { key: "schema", label: "JSON Schema", input: "json" }),
  "body-path-schema": definition("Body path matches schema", "Body", { path: "data", schema: { type: "object" } }, path,
    { key: "schema", label: "JSON Schema", input: "json" }),
  "string-prefix": definition("String starts with", "Body", { path: "data.id", value: "usr_", caseSensitive: true }, path, valueText, caseSensitive),
  "string-suffix": definition("String ends with", "Body", { path: "data.file", value: ".json", caseSensitive: true }, path, valueText, caseSensitive),
  "string-regex": definition("String matches regex", "Body", { path: "data.id", pattern: "^[a-z]+$", flags: "" }, path, pattern, flags),
  "string-length": definition("String length", "Body", { path: "data.name", min: 1, max: 120 }, path, min, max),
  "numeric-gt": definition("Number greater than", "Body", { path: "data.total", value: 0 }, path, valueNumber),
  "numeric-gte": definition("Number at least", "Body", { path: "data.total", value: 0 }, path, valueNumber),
  "numeric-lt": definition("Number less than", "Body", { path: "data.total", value: 100 }, path, valueNumber),
  "numeric-lte": definition("Number at most", "Body", { path: "data.total", value: 100 }, path, valueNumber),
  "numeric-between": definition("Number in range", "Body", { path: "data.total", min: 0, max: 100, inclusiveMin: true, inclusiveMax: true }, path, min, max,
    { key: "inclusiveMin", label: "Include minimum", input: "boolean", optional: true },
    { key: "inclusiveMax", label: "Include maximum", input: "boolean", optional: true }),
  "numeric-approx": definition("Number approximately equals", "Body", { path: "data.total", value: 1, tolerance: 0.01 }, path, valueNumber,
    { key: "tolerance", label: "Tolerance", input: "number" }),
  "array-length": definition("Array length", "Collections", { path: "data.items", min: 0, max: 100 }, path, min, max),
  "array-contains": definition("Array contains", "Collections", { path: "data.items", value: "item" }, path, valueJson),
  "array-contains-all": definition("Array contains all", "Collections", { path: "data.items", values: ["item"] }, path,
    { key: "values", label: "Required values (JSON array)", input: "json" }),
  "array-set-equals": definition("Array set equals", "Collections", { path: "data.items", values: [] }, path,
    { key: "values", label: "Expected values (JSON array)", input: "json" }),
  "array-order-equals": definition("Array order equals", "Collections", { path: "data.items", values: [] }, path,
    { key: "values", label: "Ordered values (JSON array)", input: "json" }),
  "array-unique": definition("Array values are unique", "Collections", { path: "data.items" }, path),
  "object-size": definition("Object property count", "Collections", { path: "data", min: 1 }, path, min, max),
  "object-contains": definition("Object contains fields", "Collections", { path: "data", value: { status: true } }, path,
    { key: "value", label: "Required object", input: "json" }),
  "date-valid": definition("Valid date or timestamp", "Dates", { path: "data.createdAt" }, path),
  "date-before": definition("Date is before", "Dates", { path: "data.createdAt", value: "2030-01-01T00:00:00Z" }, path,
    { key: "value", label: "Before", input: "text", placeholder: "2030-01-01T00:00:00Z" }),
  "date-after": definition("Date is after", "Dates", { path: "data.createdAt", value: "2020-01-01T00:00:00Z" }, path,
    { key: "value", label: "After", input: "text", placeholder: "2020-01-01T00:00:00Z" }),
  "date-within-window": definition("Date within window", "Dates", { path: "data.createdAt", start: "2020-01-01T00:00:00Z", end: "2030-01-01T00:00:00Z" }, path,
    { key: "start", label: "Window start", input: "text" }, { key: "end", label: "Window end", input: "text" }),
  "date-freshness": definition("Date freshness", "Dates", { path: "data.updatedAt", maxAgeMs: 300000, allowFutureMs: 5000 }, path,
    { key: "maxAgeMs", label: "Maximum age (ms)", input: "number" },
    { key: "allowFutureMs", label: "Allowed future skew (ms)", input: "number", optional: true }),
  "response-time-under": definition("Response time under", "Performance", { maxMs: 2000 },
    { key: "maxMs", label: "Maximum duration (ms)", input: "number" }),
  "payload-size": definition("Payload size", "Performance", { operator: "lte", value: 1048576 },
    { key: "operator", label: "Comparison", input: "payload-operator" },
    { key: "value", label: "Bytes", input: "number", visibleWhen: { key: "operator", notEquals: "between" } },
    { key: "min", label: "Minimum bytes", input: "number", visibleWhen: { key: "operator", equals: "between" } },
    { key: "max", label: "Maximum bytes", input: "number", visibleWhen: { key: "operator", equals: "between" } }),
} as const satisfies Record<AnyAssertionKind, AssertionEditorDefinition>;

export const ASSERTION_GROUPS = [
  "Status", "Headers & cookies", "Body", "Collections", "Dates", "Performance",
] as const;

export function assertionKindsForGroup(group: AssertionEditorDefinition["group"]): AnyAssertionKind[] {
  return (Object.keys(ASSERTION_EDITOR_CATALOGUE) as AnyAssertionKind[])
    .filter((kind) => ASSERTION_EDITOR_CATALOGUE[kind].group === group);
}

export function createDeclarativeAssertion(kind: AnyAssertionKind): DeclarativeApiAssertion {
  const definition = ASSERTION_EDITOR_CATALOGUE[kind];
  return {
    id: crypto.randomUUID(),
    kind,
    label: definition.label,
    enabled: true,
    config: structuredClone(definition.defaultConfig),
  } as DeclarativeApiAssertion;
}

export function assertionConfig(assertion: { config: Record<string, unknown> }): Record<string, unknown> {
  return assertion.config as Record<string, JsonValue | undefined>;
}
