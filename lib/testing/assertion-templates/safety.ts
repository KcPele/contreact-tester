import { containsSecretLikeValue } from "@/lib/ai/redaction";
import { parseBodyPathSegments } from "../body-path";
import {
  isCredentialBodyKey,
  isCredentialHeaderName,
} from "../credential-policy";
import {
  validateBodyPath,
  validateSafeRegexPattern,
} from "../assertion-safety";
import type { AssertionTemplateInput } from "./types";

const SAFE_NAMESPACE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const SAFE_TEMPLATE_ID = /^[a-z0-9][a-z0-9.-]{0,127}$/;
const HTTP_TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const SENSITIVE_HEADER = /(?:^|[-_])(?:auth|authorization|cookie|credential|key|secret|session|signature|token)(?:$|[-_])/i;
const UNSAFE_KEY = /^(?:__proto__|prototype|constructor)$/;
const VALUE_TYPES = new Set(["array", "boolean", "integer", "null", "number", "object", "string"]);

export function validateNamespace(value: unknown): string | undefined {
  return typeof value === "string" && SAFE_NAMESPACE.test(value) && !containsSecretLikeValue(value)
    ? undefined
    : "Namespace must be a bounded stable identifier.";
}

export function validateTemplateIdentifier(value: unknown): string | undefined {
  return typeof value === "string" && SAFE_TEMPLATE_ID.test(value) && !containsSecretLikeValue(value)
    ? undefined
    : "Template ID must be a bounded catalogue identifier.";
}

export function isPlainInputRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  if (Object.getOwnPropertySymbols(value).length > 0) return false;
  return Object.values(Object.getOwnPropertyDescriptors(value))
    .every((descriptor) => Object.hasOwn(descriptor, "value"));
}

export function unsafeInputKey(value: string): boolean {
  return UNSAFE_KEY.test(value);
}

function validateOrigin(value: string): string | undefined {
  if (value === "*") return undefined;
  if (CONTROL_CHARACTERS.test(value)) return "Origin must not contain control characters.";
  try {
    const parsed = new URL(value);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password ||
        parsed.search || parsed.hash || (parsed.pathname !== "/" && parsed.pathname !== "")) {
      return "Origin must be an HTTP(S) origin without credentials, path, query, or fragment.";
    }
    if (value !== parsed.origin) return "Origin must use its canonical origin form.";
    return undefined;
  } catch {
    return "Origin must be * or a valid HTTP(S) origin.";
  }
}

export function validateTemplateInput(
  definition: AssertionTemplateInput,
  value: unknown
): string | undefined {
  if (definition.kind === "integer") {
    if (!Number.isSafeInteger(value)) return "Value must be a safe integer.";
    const number = value as number;
    if (definition.minimum !== undefined && number < definition.minimum) {
      return `Value must be at least ${definition.minimum}.`;
    }
    if (definition.maximum !== undefined && number > definition.maximum) {
      return `Value must be at most ${definition.maximum}.`;
    }
    return undefined;
  }
  if (typeof value !== "string") return "Value must be a string.";
  if (value.length === 0) return "Value must not be empty.";
  if (definition.maximumLength !== undefined && value.length > definition.maximumLength) {
    return `Value exceeds ${definition.maximumLength} characters.`;
  }
  if (containsSecretLikeValue(value)) return "Secret-like values are not allowed.";
  if (definition.kind === "body-path") {
    if (value.length > 256) return "Body path exceeds 256 characters.";
    if (CONTROL_CHARACTERS.test(value)) return "Body path must not contain control characters.";
    const pathError = validateBodyPath(value);
    if (pathError) return pathError;
    if (parseBodyPathSegments(value)?.some(isCredentialBodyKey)) {
      return "Credential-bearing body paths are not allowed.";
    }
    return undefined;
  }
  if (definition.kind === "regex") return validateSafeRegexPattern(value);
  if (definition.kind === "origin") return value.length > 512
    ? "Origin exceeds 512 characters."
    : validateOrigin(value);
  if (definition.kind === "value-type" || definition.kind === "enum") {
    return (definition.kind === "enum" || VALUE_TYPES.has(value)) && definition.options?.includes(value)
      ? undefined
      : "Value type is not supported by this template.";
  }
  if (value.length > 128 || !HTTP_TOKEN.test(value)) {
    return "Name must be a bounded HTTP token.";
  }
  if (definition.kind === "header-name" &&
      (isCredentialHeaderName(value) || SENSITIVE_HEADER.test(value))) {
    return "Sensitive header names are not allowed.";
  }
  return undefined;
}
