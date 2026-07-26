const MAX_TEXT_CHARS = 4_000;
const MAX_VALUE_STRING_CHARS = 1_000;
const MAX_ARRAY_ITEMS = 20;
const MAX_OBJECT_KEYS = 60;
const MAX_DEPTH = 6;
const MAX_SERIALIZED_VALUE_CHARS = 8_000;
const MAX_SANITIZED_OPERATION_CHARS = 50_000;

const SENSITIVE_NAME = /(?:authorization|cookie|set-cookie|api[-_]?key|password|passwd|secret|token|session|credential|private[-_]?key)/i;
const INJECTION_LINE = /(?:ignore\s+(?:all\s+)?previous|system\s+prompt|developer\s+message|reveal\s+(?:the\s+)?(?:prompt|instructions)|act\s+as\s+(?:system|developer)|<\/?(?:system|assistant|developer)>|<\/?untrusted_operation_json>)/i;
const SECRET_VALUE = /(?:bearer\s+[a-z0-9._~+/=-]{8,}|basic\s+[a-z0-9+/=]{12,}|\bsk-[a-z0-9_-]{8,}|\bgh[pousr]_[a-z0-9]{20,}|\bAKIA[A-Z0-9]{16}|\bxox[baprs]-[a-z0-9-]{10,}|\beyJ[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}|(?:access[_-]?token|api[_-]?key|session|password)\s*[=:]\s*[^\s&#,;]{4,}|-----BEGIN\s+(?:(?:RSA|EC|OPENSSH)\s+)?PRIVATE\s+KEY-----|(?:set-)?cookie\s*:\s*[^\s,;]{8,})/gi;

export function containsSecretLikeValue(value: string): boolean {
  return new RegExp(SECRET_VALUE.source, "i").test(value);
}

export type AiOperationParameterInput = {
  name: string;
  location: "path" | "query" | "header" | "cookie";
  required: boolean;
  description: string;
  schema: unknown;
  example: unknown;
};

export type AiOperationBodyInput = {
  contentType: string;
  schema: unknown;
  example: unknown;
};

export type AiOperationResponseInput = AiOperationBodyInput & {
  status: string;
  description: string;
};

export type AiOperationAuthHintInput = {
  kind: "bearer" | "basic" | "apiKey" | "oauth2" | "openId" | "mutualTLS" | "unknown";
  location: "query" | "header" | "cookie" | null;
  name: string | null;
};

export type AiOperationInput = {
  endpointId: string;
  method: string;
  path: string;
  operationId?: string;
  summary: string;
  description: string;
  tags: string[];
  parameters: AiOperationParameterInput[];
  authentication: AiOperationAuthHintInput[];
  requestBody: AiOperationBodyInput | null;
  responses: AiOperationResponseInput[];
};

export type AiBodySharingPolicy = {
  shareRequestBodies: boolean;
  shareResponseBodies: boolean;
};

export type SanitizedAiOperation = Omit<AiOperationInput, "authentication"> & {
  authentication: {
    present: boolean;
    hints: AiOperationAuthHintInput[];
  };
};

type WarningCollector = Set<string>;

function sanitizeDocumentation(value: string, warnings: WarningCollector): string {
  const safeLines = value.split(/\r?\n/).filter((line) => {
    if (!INJECTION_LINE.test(line)) return true;
    warnings.add("Prompt-injection-like untrusted documentation was removed.");
    return false;
  });
  const joined = safeLines.join("\n").slice(0, MAX_TEXT_CHARS);
  if (joined.length < safeLines.join("\n").length) {
    warnings.add("Untrusted documentation was bounded to the prompt limit.");
  }
  return redactSecretText(joined, warnings);
}

function redactSecretText(value: string, warnings: WarningCollector): string {
  const redacted = value.replace(SECRET_VALUE, "[REDACTED]");
  if (redacted !== value) warnings.add("Secret-like example values were redacted.");
  if (redacted.length <= MAX_VALUE_STRING_CHARS) return redacted;
  warnings.add("Schema or example values were bounded to the prompt limit.");
  return `${redacted.slice(0, MAX_VALUE_STRING_CHARS)}…[TRUNCATED]`;
}

function sanitizeValue(
  value: unknown,
  warnings: WarningCollector,
  depth = 0,
  key = ""
): unknown {
  if (SENSITIVE_NAME.test(key)) {
    warnings.add("Secret-like example values were redacted.");
    return "[REDACTED]";
  }
  if (value === null || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") return sanitizeDocumentation(value, warnings);
  if (typeof value !== "object") return null;
  if (depth >= MAX_DEPTH) {
    warnings.add("Schema or example values were bounded to the prompt limit.");
    return "[MAX_DEPTH]";
  }
  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY_ITEMS) {
      warnings.add("Schema or example values were bounded to the prompt limit.");
    }
    return value.slice(0, MAX_ARRAY_ITEMS)
      .map((item) => sanitizeValue(item, warnings, depth + 1));
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > MAX_OBJECT_KEYS) {
    warnings.add("Schema or example values were bounded to the prompt limit.");
  }
  const sanitized = Object.fromEntries(entries.slice(0, MAX_OBJECT_KEYS).flatMap(([name, item]) => {
    const safeName = sanitizeDocumentation(name, warnings).slice(0, 128);
    if (!safeName) return [];
    return [[safeName, sanitizeValue(item, warnings, depth + 1, name)]];
  }));
  if (JSON.stringify(sanitized).length > MAX_SERIALIZED_VALUE_CHARS) {
    warnings.add("Schema or example values were bounded to the prompt limit.");
    return "[OMITTED: VALUE EXCEEDED PROMPT LIMIT]";
  }
  return sanitized;
}

export function sanitizeOperationForAi(
  input: AiOperationInput,
  policy: AiBodySharingPolicy
): { operation: SanitizedAiOperation; warnings: string[] } {
  const warnings: WarningCollector = new Set();
  const authenticationHints: AiOperationAuthHintInput[] = input.authentication.map((hint) => ({
    kind: hint.kind,
    location: hint.location,
    name: hint.name ? sanitizeDocumentation(hint.name, warnings).slice(0, 128) : null,
  }));
  const parameters = input.parameters.flatMap((parameter) => {
    if (parameter.location === "cookie") {
      warnings.add("Cookie parameters were omitted from the AI prompt.");
      authenticationHints.push({ kind: "unknown", location: "cookie", name: null });
      return [];
    }
    if (SENSITIVE_NAME.test(parameter.name)) {
      warnings.add(
        parameter.location === "header"
          ? "Sensitive header parameters were omitted from the AI prompt."
          : "Sensitive authentication parameters were omitted from the AI prompt."
      );
      if (["query", "header"].includes(parameter.location)) {
        authenticationHints.push({
          kind: "unknown",
          location: parameter.location as "query" | "header",
          name: null,
        });
      }
      return [];
    }
    const safeName = sanitizeDocumentation(parameter.name, warnings).slice(0, 128);
    if (!safeName) return [];
    return [{
      name: safeName,
      location: parameter.location,
      required: parameter.required,
      description: sanitizeDocumentation(parameter.description, warnings),
      schema: sanitizeValue(parameter.schema, warnings),
      example: sanitizeValue(parameter.example, warnings),
    }];
  });

  const requestBody = input.requestBody === null ? null : {
    contentType: sanitizeDocumentation(input.requestBody.contentType, warnings).slice(0, 128),
    schema: sanitizeValue(input.requestBody.schema, warnings),
    example: policy.shareRequestBodies
      ? sanitizeValue(input.requestBody.example, warnings)
      : null,
  };
  if (input.requestBody && !policy.shareRequestBodies) {
    warnings.add("Request examples were omitted by privacy policy.");
  }

  const responses = input.responses.slice(0, 20).map((response) => ({
    status: sanitizeDocumentation(response.status, warnings).slice(0, 16),
    description: sanitizeDocumentation(response.description, warnings),
    contentType: sanitizeDocumentation(response.contentType, warnings).slice(0, 128),
    schema: sanitizeValue(response.schema, warnings),
    example: policy.shareResponseBodies
      ? sanitizeValue(response.example, warnings)
      : null,
  }));
  if (input.responses.length > 20) {
    warnings.add("Response definitions were bounded to the prompt limit.");
  }
  if (input.responses.length > 0 && !policy.shareResponseBodies) {
    warnings.add("Response examples were omitted by privacy policy.");
  }

  let operation = {
      endpointId: sanitizeDocumentation(input.endpointId, warnings).slice(0, 128),
      method: input.method.slice(0, 16).toUpperCase(),
      path: sanitizeDocumentation(input.path.split("?")[0], warnings).slice(0, 512),
      operationId: input.operationId
        ? sanitizeDocumentation(input.operationId, warnings).slice(0, 128)
        : undefined,
      summary: sanitizeDocumentation(input.summary, warnings),
      description: sanitizeDocumentation(input.description, warnings),
      tags: input.tags.slice(0, 20).map((tag) => sanitizeDocumentation(tag, warnings)),
      parameters,
      requestBody,
      responses,
      authentication: {
        present: authenticationHints.length > 0,
        hints: authenticationHints.slice(0, 20),
      },
    };
  if (JSON.stringify(operation).length > MAX_SANITIZED_OPERATION_CHARS) {
    warnings.add("The operation contract was bounded to the aggregate prompt limit.");
    operation = {
      ...operation,
      parameters: operation.parameters.slice(0, 30).map((parameter) => ({
        ...parameter,
        schema: "[OMITTED: AGGREGATE PROMPT LIMIT]",
        example: null,
      })),
      requestBody: operation.requestBody && {
        ...operation.requestBody,
        schema: "[OMITTED: AGGREGATE PROMPT LIMIT]",
        example: null,
      },
      responses: operation.responses.map((response) => ({
        ...response,
        schema: "[OMITTED: AGGREGATE PROMPT LIMIT]",
        example: null,
      })),
    };
  }
  if (JSON.stringify(operation).length > MAX_SANITIZED_OPERATION_CHARS) {
    warnings.add("Untrusted documentation collections were reduced to the prompt limit.");
    operation = {
      ...operation,
      summary: operation.summary.slice(0, 500),
      description: "",
      tags: operation.tags.slice(0, 10).map((tag) => tag.slice(0, 100)),
      parameters: operation.parameters.slice(0, 20).map((parameter) => ({
        ...parameter,
        description: "",
        schema: "[OMITTED: AGGREGATE PROMPT LIMIT]",
        example: null,
      })),
      requestBody: operation.requestBody && {
        ...operation.requestBody,
        schema: "[OMITTED: AGGREGATE PROMPT LIMIT]",
        example: null,
      },
      responses: operation.responses.slice(0, 20).map((response) => ({
        ...response,
        description: response.description.slice(0, 200),
        schema: "[OMITTED: AGGREGATE PROMPT LIMIT]",
        example: null,
      })),
    };
  }
  return {
    operation,
    warnings: [...warnings],
  };
}
