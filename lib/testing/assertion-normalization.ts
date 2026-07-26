import { z } from "zod";
import { parseAssertionTimestamp } from "./assertion-date";
import {
  validateBodyPath,
  validateJsonValue,
  validateSafeRegexPattern,
} from "./assertion-safety";
import type {
  AnyApiAssertion,
  AnyAssertionKind,
  DeclarativeApiAssertion,
} from "./types";

export type AssertionValidationError = { path: string; message: string };
export type AssertionNormalizationResult =
  | { ok: true; assertion: DeclarativeApiAssertion; migrated: boolean }
  | { ok: false; errors: AssertionValidationError[] };

const legacyKinds = new Set<AnyAssertionKind>([
  "status-equals", "status-in", "response-time-under", "header-exists",
  "header-equals", "body-path-exists", "body-path-equals", "body-path-type",
  "body-schema",
]);

const finite = z.number().finite();
const whole = finite.int().nonnegative();
const status = whole.min(100).max(599);
const name = z.string().trim().min(1).max(256).refine(
  (value) => !/[\r\n]/.test(value),
  "Name must not contain line breaks"
);
const path = z.string().superRefine((value, context) => {
  const error = validateBodyPath(value);
  if (error) context.addIssue({ code: "custom", message: error });
});
const jsonValue = z.unknown().superRefine((value, context) => {
  const error = validateJsonValue(value);
  if (error) context.addIssue({ code: "custom", message: error });
});
const jsonObject = jsonValue.refine(
  (value) => typeof value === "object" && value !== null && !Array.isArray(value),
  "Expected a JSON object"
);
const jsonSchema = z.union([jsonObject, z.boolean()]);
const regex = z.strictObject({
  pattern: z.string().superRefine((value, context) => {
    const error = validateSafeRegexPattern(value);
    if (error) context.addIssue({ code: "custom", message: error });
  }),
  flags: z.enum(["", "i", "m", "u", "im", "iu", "mu", "imu"]).optional(),
});
const pathRegex = regex.extend({ path });
const pathString = z.strictObject({
  path,
  value: z.string().min(1).max(65_536),
  caseSensitive: z.boolean().optional(),
});
const pathNumber = z.strictObject({ path, value: finite });
const sizeRange = z.strictObject({
  path,
  min: whole.optional(),
  max: whole.optional(),
}).superRefine((value, context) => {
  if (value.min === undefined && value.max === undefined) {
    context.addIssue({ code: "custom", path: ["min"], message: "Minimum or maximum is required" });
  }
  if (value.min !== undefined && value.max !== undefined && value.min > value.max) {
    context.addIssue({ code: "custom", path: ["min"], message: "Minimum must not exceed maximum" });
  }
});
const timestamp = z.union([z.string().min(1).max(128), finite]).refine(
  (value) => parseAssertionTimestamp(value) !== undefined,
  "Timestamp must be a valid ISO timestamp with timezone or epoch milliseconds"
);
const nonEmptyContainedValue = jsonValue.superRefine((value, context) => {
  if (value === "" || (Array.isArray(value) && value.length === 0) ||
      (typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).length === 0)) {
    context.addIssue({ code: "custom", message: "Contained value must not be empty" });
  }
});
const nonEmptyJsonObject = jsonObject.refine(
  (value) => typeof value === "object" && value !== null && Object.keys(value).length > 0,
  "Contained object must not be empty"
);

function orderedRange<T extends { min: number; max: number }>(schema: z.ZodType<T>) {
  return schema.superRefine((value, context) => {
    if (value.min > value.max) {
      context.addIssue({ code: "custom", path: ["min"], message: "Minimum must not exceed maximum" });
    }
  });
}

const schemas: Record<AnyAssertionKind, z.ZodType> = {
  "status-equals": z.strictObject({ status }),
  "status-in": z.strictObject({ statuses: z.array(status).min(1).max(100) }),
  "response-time-under": z.strictObject({ maxMs: finite.nonnegative() }),
  "header-exists": z.strictObject({ name }),
  "header-equals": z.strictObject({ name, value: z.string().max(65_536) }),
  "body-path-exists": z.strictObject({ path }),
  "body-path-equals": z.strictObject({ path, value: jsonValue }),
  "body-path-type": z.strictObject({
    path,
    valueType: z.enum(["array", "boolean", "integer", "null", "number", "object", "string"]),
  }),
  "body-schema": z.strictObject({ schema: jsonSchema }),
  "status-class": z.strictObject({ class: z.union([
    z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5),
  ]) }),
  "status-between": orderedRange(z.strictObject({ min: status, max: status })),
  "status-not": z.strictObject({ statuses: z.array(status).min(1).max(100) }),
  "header-missing": z.strictObject({ name }),
  "header-contains": z.strictObject({
    name, value: z.string().min(1).max(65_536), caseSensitive: z.boolean().optional(),
  }),
  "header-regex": regex.extend({ name }),
  "content-type": z.strictObject({
    mediaType: z.string().trim().min(3).max(256).regex(/^[^\s/;]+\/[^\s/;]+$/),
  }),
  "cookie-exists": z.strictObject({ name }),
  "cookie-attribute": z.strictObject({
    name,
    attribute: z.enum(["domain", "expires", "httponly", "max-age", "path", "samesite", "secure"]),
    value: z.union([z.string().max(2_048), z.boolean()]).optional(),
  }).superRefine((value, context) => {
    const booleanAttribute = value.attribute === "secure" || value.attribute === "httponly";
    if (booleanAttribute && value.value !== undefined && typeof value.value !== "boolean") {
      context.addIssue({ code: "custom", path: ["value"], message: "Boolean cookie attribute requires a boolean value" });
    }
    if (!booleanAttribute && typeof value.value !== "string") {
      context.addIssue({ code: "custom", path: ["value"], message: "Cookie attribute value is required" });
    }
  }),
  "body-path-missing": z.strictObject({ path }),
  "body-path-not-equals": z.strictObject({ path, value: jsonValue }),
  "body-path-contains": z.strictObject({ path, value: nonEmptyContainedValue }),
  "string-prefix": pathString,
  "string-suffix": pathString,
  "string-regex": pathRegex,
  "string-length": sizeRange,
  "numeric-gt": pathNumber,
  "numeric-gte": pathNumber,
  "numeric-lt": pathNumber,
  "numeric-lte": pathNumber,
  "numeric-between": orderedRange(z.strictObject({
    path, min: finite, max: finite,
    inclusiveMin: z.boolean().optional(), inclusiveMax: z.boolean().optional(),
  })),
  "numeric-approx": z.strictObject({ path, value: finite, tolerance: finite.nonnegative() }),
  "array-length": sizeRange,
  "array-contains": z.strictObject({ path, value: jsonValue }),
  "array-contains-all": z.strictObject({ path, values: z.array(jsonValue).min(1).max(10_000) }),
  "array-set-equals": z.strictObject({ path, values: z.array(jsonValue).max(10_000) }),
  "array-order-equals": z.strictObject({ path, values: z.array(jsonValue).max(10_000) }),
  "array-unique": z.strictObject({ path }),
  "object-size": sizeRange,
  "object-contains": z.strictObject({ path, value: nonEmptyJsonObject }),
  "date-valid": z.strictObject({ path }),
  "date-before": z.strictObject({ path, value: timestamp }),
  "date-after": z.strictObject({ path, value: timestamp }),
  "date-within-window": z.strictObject({ path, start: timestamp, end: timestamp })
    .superRefine((value, context) => {
      const start = parseAssertionTimestamp(value.start);
      const end = parseAssertionTimestamp(value.end);
      if (start !== undefined && end !== undefined && start > end) {
        context.addIssue({ code: "custom", path: ["start"], message: "Window start must not exceed end" });
      }
    }),
  "date-freshness": z.strictObject({
    path, maxAgeMs: finite.nonnegative(), allowFutureMs: finite.nonnegative().optional(),
  }),
  "body-path-schema": z.strictObject({ path, schema: jsonSchema }),
  "payload-size": z.union([
    z.strictObject({ operator: z.enum(["lt", "lte", "gt", "gte"]), value: whole }),
    orderedRange(z.strictObject({ operator: z.literal("between"), min: whole, max: whole })),
  ]),
};

export function isSupportedAssertionKind(value: unknown): value is AnyAssertionKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(schemas, value);
}

function migrateLegacy(value: Record<string, unknown>): unknown {
  switch (value.kind) {
    case "status-equals": return { status: value.expected };
    case "status-in": return { statuses: value.expected };
    case "response-time-under": return { maxMs: value.expected };
    case "header-exists": return { name: value.path };
    case "header-equals": return { name: value.path, value: value.expected };
    case "body-path-exists": return { path: value.path };
    case "body-path-equals": return { path: value.path, value: value.expected };
    case "body-path-type": return { path: value.path, valueType: value.expected };
    case "body-schema": return { schema: value.expected };
    default: return undefined;
  }
}

function errorsFrom(error: z.ZodError): AssertionValidationError[] {
  return error.issues.map((issue) => ({
    path: issue.path.length === 0 ? "config" : `config.${issue.path.join(".")}`,
    message: issue.message,
  }));
}

export function normalizeAssertion(value: unknown): AssertionNormalizationResult {
  try {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return { ok: false, errors: [{ path: "assertion", message: "Assertion must be an object" }] };
    }
    const raw = value as Record<string, unknown>;
    if (
      !isSupportedAssertionKind(raw.kind)
    ) {
      return { ok: false, errors: [{ path: "kind", message: "Assertion kind is not supported" }] };
    }
    if (typeof raw.id !== "string" || raw.id.length === 0) {
      return { ok: false, errors: [{ path: "id", message: "Assertion ID is required" }] };
    }
    if (typeof raw.label !== "string" || raw.label.trim().length === 0) {
      return { ok: false, errors: [{ path: "label", message: "Assertion label is required" }] };
    }
    if (typeof raw.enabled !== "boolean") {
      return { ok: false, errors: [{ path: "enabled", message: "Enabled must be boolean" }] };
    }
    const kind = raw.kind as AnyAssertionKind;
    const migrated = raw.config === undefined;
    if (migrated && !legacyKinds.has(kind)) {
      return { ok: false, errors: [{ path: "config", message: "Assertion config is required" }] };
    }
    if (!migrated && (Object.hasOwn(raw, "path") || Object.hasOwn(raw, "expected"))) {
      return { ok: false, errors: [{ path: "config", message: "Declarative assertions cannot mix legacy fields" }] };
    }
    const parsed = schemas[kind].safeParse(
      migrated ? migrateLegacy(raw) : raw.config
    );
    if (!parsed.success) return { ok: false, errors: errorsFrom(parsed.error) };
    const assertion = structuredClone({
      id: raw.id,
      kind,
      label: raw.label,
      enabled: raw.enabled,
      config: parsed.data,
    }) as DeclarativeApiAssertion;
    return { ok: true, assertion, migrated };
  } catch (error) {
    return {
      ok: false,
      errors: [{
        path: "assertion",
        message: error instanceof Error ? error.message : "Assertion could not be normalized",
      }],
    };
  }
}

export function normalizeAssertions(
  assertions: readonly AnyApiAssertion[]
): AssertionNormalizationResult[] {
  return assertions.map(normalizeAssertion);
}
