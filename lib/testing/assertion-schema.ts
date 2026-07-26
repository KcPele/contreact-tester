import Ajv from "ajv";
import Ajv2019 from "ajv/dist/2019";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { resolveBodyPath } from "./body-path";
import { validateJsonValue, validateSafeRegexPattern } from "./assertion-safety";
import { makeAssertionResult } from "./assertion-result";
import { isRecord } from "./assertion-values";
import type { AssertionResult, DeclarativeApiAssertion, TestResponseRecord } from "./types";

const ajvOptions = {
  allErrors: false,
  addUsedSchema: false,
  coerceTypes: false,
  ownProperties: true,
  strict: false,
  validateSchema: true,
  loopEnum: 1_000,
  loopRequired: 1_000,
} as const;
const draft7 = new Ajv(ajvOptions);
const draft2019 = new Ajv2019(ajvOptions);
const draft2020 = new Ajv2020(ajvOptions);
addFormats(draft7);
addFormats(draft2019);
addFormats(draft2020);

function dialectFor(schema: Record<string, unknown> | boolean) {
  if (!isRecord(schema) || schema.$schema === undefined ||
      schema.$schema === "https://json-schema.org/draft/2020-12/schema") return draft2020;
  if (schema.$schema === "https://json-schema.org/draft/2019-09/schema") return draft2019;
  if (schema.$schema === "http://json-schema.org/draft-07/schema#" ||
      schema.$schema === "https://json-schema.org/draft-07/schema") return draft7;
  return undefined;
}

function schemaSafetyError(schema: unknown): string | undefined {
  const stack = [schema];
  let nodes = 0;
  while (stack.length > 0) {
    const value = stack.pop();
    nodes += 1;
    if (nodes > 20_000) return "Schema exceeds the node limit";
    if (Array.isArray(value)) {
      stack.push(...value);
      continue;
    }
    if (!isRecord(value)) continue;
    if (value.$async === true) return "Asynchronous schemas are not supported";
    if (typeof value.$ref === "string" && !value.$ref.startsWith("#")) {
      return "Remote schema references are not supported";
    }
    if (typeof value.pattern === "string") {
      const error = validateSafeRegexPattern(value.pattern);
      if (error) return `Unsafe schema pattern: ${error}`;
    }
    if (isRecord(value.patternProperties)) {
      for (const pattern of Object.keys(value.patternProperties)) {
        const error = validateSafeRegexPattern(pattern);
        if (error) return `Unsafe patternProperties pattern: ${error}`;
      }
    }
    stack.push(...Object.values(value));
  }
  return undefined;
}

export function evaluateSchemaAssertion(
  assertion: DeclarativeApiAssertion,
  response: TestResponseRecord
): AssertionResult | undefined {
  if (assertion.kind !== "body-schema" && assertion.kind !== "body-path-schema") {
    return undefined;
  }
  const config = assertion.config as { path?: string; schema: Record<string, unknown> | boolean };
  let value = response.body;
  if (config.path !== undefined) {
    const resolved = resolveBodyPath(response.body, config.path);
    if (!resolved.found) return makeAssertionResult(assertion, false, undefined,
      resolved.unsafe ? `Body path ${config.path} could not be resolved safely` : `Body path ${config.path} does not exist`, config.schema);
    value = resolved.value;
  }
  const safetyError = schemaSafetyError(config.schema);
  if (safetyError) return makeAssertionResult(assertion, false, undefined, safetyError, config.schema);
  const bodyError = validateJsonValue(value);
  if (bodyError) return makeAssertionResult(assertion, false, undefined,
    `Response value cannot be schema-validated safely: ${bodyError}`, config.schema);
  try {
    const dialect = dialectFor(config.schema);
    if (!dialect) return makeAssertionResult(assertion, false, undefined,
      `JSON Schema dialect ${String(isRecord(config.schema) ? config.schema.$schema : "unknown")} is not supported`, config.schema);
    const validate = dialect.compile(config.schema);
    if (validate(value)) return makeAssertionResult(assertion, true, value, "Response body matches the schema", config.schema);
    const issue = validate.errors?.[0];
    const missingProperty = issue?.keyword === "required" &&
      typeof issue.params.missingProperty === "string"
      ? issue.params.missingProperty
      : undefined;
    const basePath = issue?.instancePath ? `$${issue.instancePath}` : "$";
    const path = missingProperty
      ? `${basePath === "$" ? "$" : basePath}.${missingProperty}`
      : basePath;
    return makeAssertionResult(assertion, false, value,
      `${path}: ${issue?.message ?? "schema validation failed"}`, config.schema);
  } catch (error) {
    return makeAssertionResult(assertion, false, undefined,
      `Schema could not be evaluated: ${error instanceof Error ? error.message : "unknown schema error"}`, config.schema);
  }
}
