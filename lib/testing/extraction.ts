import { parseBodyPathSegments, resolveBodyPath } from "./body-path";
import {
  REDACTED,
  isSensitiveEvidenceBodyKey,
  isSensitiveEvidenceHeaderName,
  redactAndBoundError,
  redactAndBoundLabel,
  redactAndBoundValue,
  type EvidenceOptions,
} from "./evidence";
import { immutableSnapshot } from "./snapshots";
import type { StoredExtractionResult, TestResponseRecord } from "./types";

export type ExtractionValueType =
  | "string"
  | "number"
  | "integer"
  | "boolean"
  | "object"
  | "array"
  | "null";

export type RuntimeValue =
  | string
  | number
  | boolean
  | null
  | readonly RuntimeValue[]
  | { readonly [key: string]: RuntimeValue };

export type ResponseExtraction = {
  id: string;
  variable: string;
  source:
    | { kind: "body"; path: string }
    | { kind: "header"; name: string };
  valueType?: ExtractionValueType;
  secret?: boolean;
};

export type RuntimeVariable = {
  name: string;
  value: RuntimeValue;
  displayValue: RuntimeValue;
  secret: boolean;
  source: string;
};

export type RuntimeVariableContext = Readonly<Record<string, RuntimeVariable>>;

export type ResponseExtractionResult =
  | {
      success: true;
      extractionId: string;
      variable: RuntimeVariable;
    }
  | {
      success: false;
      extractionId: string;
      variable: string;
      source: string;
      code: "missing" | "type" | "invalid-path" | "invalid-variable";
      message: string;
    };

function sourceLabel(extraction: ResponseExtraction): string {
  return extraction.source.kind === "body"
    ? `body:${extraction.source.path}`
    : `header:${extraction.source.name}`;
}

function actualType(value: unknown): ExtractionValueType | "undefined" {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number" && Number.isInteger(value)) return "integer";
  if (typeof value === "object") return "object";
  if (typeof value === "string") return "string";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return "undefined";
}

function matchesType(value: unknown, expected: ExtractionValueType): boolean {
  if (expected === "number") return typeof value === "number" && Number.isFinite(value);
  if (expected === "integer") return typeof value === "number" && Number.isInteger(value);
  if (expected === "array") return Array.isArray(value);
  if (expected === "object") {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  if (expected === "null") return value === null;
  return typeof value === expected;
}

function isRuntimeValue(
  value: unknown,
  ancestors = new WeakSet<object>()
): value is RuntimeValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return true;
  }
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object") return false;
  if (ancestors.has(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) {
    return false;
  }
  ancestors.add(value);
  const valid = Object.values(value).every((child) =>
    isRuntimeValue(child, ancestors)
  );
  ancestors.delete(value);
  return valid;
}

function headerValue(
  headers: Record<string, string>,
  name: string
): string | undefined {
  const normalized = name.toLowerCase();
  const key = Object.keys(headers).find(
    (candidate) => candidate.toLowerCase() === normalized
  );
  return key === undefined ? undefined : headers[key];
}

export function extractResponseVariable(
  response: TestResponseRecord,
  extraction: ResponseExtraction,
  evidence: EvidenceOptions = {}
): ResponseExtractionResult {
  const source = sourceLabel(extraction);
  if (
    extraction.variable.length === 0 ||
    ["__proto__", "prototype", "constructor"].includes(extraction.variable)
  ) {
    return {
      success: false,
      extractionId: extraction.id,
      variable: extraction.variable,
      source,
      code: "invalid-variable",
      message: `Runtime variable name ${extraction.variable || "(empty)"} is invalid`,
    };
  }
  let value: unknown;
  if (extraction.source.kind === "body") {
    const resolved = resolveBodyPath(response.body, extraction.source.path);
    if (!resolved.found) {
      return {
        success: false,
        extractionId: extraction.id,
        variable: extraction.variable,
        source,
        code: resolved.unsafe ? "invalid-path" : "missing",
        message: resolved.unsafe
          ? `Body path ${extraction.source.path} is invalid or unsafe`
          : `Body path ${extraction.source.path} is missing`,
      };
    }
    value = resolved.value;
  } else {
    value = headerValue(response.headers, extraction.source.name);
    if (value === undefined) {
      return {
        success: false,
        extractionId: extraction.id,
        variable: extraction.variable,
        source,
        code: "missing",
        message: `Response header ${extraction.source.name} is missing`,
      };
    }
  }

  if (extraction.valueType && !matchesType(value, extraction.valueType)) {
    return {
      success: false,
      extractionId: extraction.id,
      variable: extraction.variable,
      source,
      code: "type",
      message: `Expected ${extraction.valueType}, received ${actualType(value)}`,
    };
  }

  if (!isRuntimeValue(value)) {
    return {
      success: false,
      extractionId: extraction.id,
      variable: extraction.variable,
      source,
      code: "type",
      message: "Extracted value is not JSON-compatible runtime data",
    };
  }

  const secret =
    extraction.secret === true ||
    (extraction.source.kind === "header"
      ? isSensitiveEvidenceHeaderName(extraction.source.name, evidence)
      : (parseBodyPathSegments(extraction.source.path) ?? []).some((segment) =>
          isSensitiveEvidenceBodyKey(segment, evidence)
        ));
  return {
    success: true,
    extractionId: extraction.id,
    variable: {
      name: extraction.variable,
      value: structuredClone(value),
      displayValue: secret ? REDACTED : structuredClone(value),
      secret,
      source,
    },
  };
}

export function applyResponseExtractions(
  context: RuntimeVariableContext,
  response: TestResponseRecord,
  extractions: readonly ResponseExtraction[],
  evidence: EvidenceOptions = {}
): { context: RuntimeVariableContext; results: ResponseExtractionResult[] } {
  const next: Record<string, RuntimeVariable> = structuredClone(context);
  const results = extractions.map((extraction) => {
    const result = extractResponseVariable(response, extraction, evidence);
    if (result.success) next[result.variable.name] = result.variable;
    return result;
  });
  return immutableSnapshot({ context: next, results });
}

export function storeExtractionResults(
  results: readonly ResponseExtractionResult[],
  evidence: EvidenceOptions = {}
): StoredExtractionResult[] {
  return results.map((result) => {
    const extractionId = redactAndBoundLabel(result.extractionId, evidence).value;
    if (!result.success) {
      return {
        success: false,
        extractionId,
        variable: redactAndBoundLabel(result.variable, evidence).value,
        source: redactAndBoundLabel(result.source, evidence).value,
        code: result.code,
        message: redactAndBoundError(result.message, evidence).value,
      };
    }
    const value = redactAndBoundValue(result.variable.displayValue, evidence);
    return {
      success: true,
      extractionId,
      variable: redactAndBoundLabel(result.variable.name, evidence).value,
      source: redactAndBoundLabel(result.variable.source, evidence).value,
      secret: result.variable.secret,
      value: value.value,
      ...(value.truncation ? { valueTruncation: value.truncation } : {}),
    };
  });
}
