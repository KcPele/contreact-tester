import type {
  AssertionResult,
  EvidenceTruncation,
  TestRequestRecord,
  TestResponseRecord,
  ValueTruncation,
} from "./types";
import {
  isCredentialHeaderName,
  isCredentialQueryName,
} from "./credential-policy";

export const REDACTED = "[REDACTED]";
const CIRCULAR = "[Circular]";
const encoder = new TextEncoder();

const sensitiveKeys = new Set([
  "password",
  "passwd",
  "secret",
  "token",
  "accesstoken",
  "refreshtoken",
  "apikey",
  "privatekey",
  "clientsecret",
  "authorization",
  "credential",
  "sessionid",
  "sessiontoken",
  "session",
  "cookie",
  "cookies",
  "setcookie",
]);

const additionalSensitiveQueryKeys = new Set([
  "secret",
  "password",
]);

export type EvidenceOptions = {
  secretValues?: readonly string[];
  sensitiveHeaderNames?: readonly string[];
  sensitiveBodyKeys?: readonly string[];
  sensitiveQueryNames?: readonly string[];
  maxBodyBytes?: number;
  maxHeaderCount?: number;
  maxHeaderNameBytes?: number;
  maxHeaderValueBytes?: number;
  maxMethodBytes?: number;
  maxUrlBytes?: number;
  maxErrorBytes?: number;
  maxLabelBytes?: number;
  maxAssertionValueBytes?: number;
};

type ResolvedEvidenceOptions = Required<
  Omit<
    EvidenceOptions,
    | "secretValues"
    | "sensitiveHeaderNames"
    | "sensitiveBodyKeys"
    | "sensitiveQueryNames"
  >
> & {
  secretValues: readonly string[];
  sensitiveHeaderNames: readonly string[];
  sensitiveBodyKeys: readonly string[];
  sensitiveQueryNames: readonly string[];
};

export type BoundedValue = {
  value: unknown;
  truncation?: ValueTruncation;
};

function resolveOptions(options: EvidenceOptions = {}): ResolvedEvidenceOptions {
  return {
    secretValues: options.secretValues ?? [],
    sensitiveHeaderNames: options.sensitiveHeaderNames ?? [],
    sensitiveBodyKeys: options.sensitiveBodyKeys ?? [],
    sensitiveQueryNames: options.sensitiveQueryNames ?? [],
    maxBodyBytes: options.maxBodyBytes ?? 256 * 1024,
    maxHeaderCount: options.maxHeaderCount ?? 64,
    maxHeaderNameBytes: options.maxHeaderNameBytes ?? 256,
    maxHeaderValueBytes: options.maxHeaderValueBytes ?? 8 * 1024,
    maxMethodBytes: options.maxMethodBytes ?? 32,
    maxUrlBytes: options.maxUrlBytes ?? 16 * 1024,
    maxErrorBytes: options.maxErrorBytes ?? 8 * 1024,
    maxLabelBytes: options.maxLabelBytes ?? 4 * 1024,
    maxAssertionValueBytes: options.maxAssertionValueBytes ?? 64 * 1024,
  };
}

function bytes(value: string): number {
  return encoder.encode(value).byteLength;
}

function truncateText(
  value: string,
  maxBytes: number
): { value: string; truncation?: ValueTruncation } {
  const originalBytes = bytes(value);
  if (originalBytes <= maxBytes) return { value };
  let stored = "";
  let storedBytes = 0;
  for (const character of value) {
    const characterBytes = bytes(character);
    if (storedBytes + characterBytes > maxBytes) break;
    stored += character;
    storedBytes += characterBytes;
  }
  return {
    value: stored,
    truncation: { originalBytes, storedBytes },
  };
}

function secretVariants(secretValues: readonly string[]): string[] {
  const variants = new Set<string>();
  for (const secret of secretValues) {
    if (secret.length === 0) continue;
    variants.add(secret);
    variants.add(encodeURIComponent(secret));
    variants.add(encodeURIComponent(secret).replaceAll("%20", "+"));
  }
  return [...variants].sort((left, right) => right.length - left.length);
}

export function redactText(value: string, options: EvidenceOptions = {}): string {
  let redacted = value;
  for (const secret of secretVariants(options.secretValues ?? [])) {
    redacted = redacted.split(secret).join(REDACTED);
  }
  return redacted
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, `$1 ${REDACTED}`)
    .replace(
      /\b(password|passwd|token|access_token|refresh_token|api[_-]?key|secret)=([^\s&,;]+)/gi,
      `$1=${REDACTED}`
    );
}

function normalizedKey(value: string): string {
  return value.toLowerCase().replaceAll(/[^a-z0-9]/g, "");
}

export function isSensitiveEvidenceBodyKey(
  name: string,
  options: EvidenceOptions = {}
): boolean {
  const configured = new Set(
    (options.sensitiveBodyKeys ?? []).map(normalizedKey)
  );
  return sensitiveKeys.has(normalizedKey(name)) || configured.has(normalizedKey(name));
}

export function isSensitiveEvidenceHeaderName(
  name: string,
  options: EvidenceOptions = {}
): boolean {
  const normalized = name.toLowerCase();
  return (
    isCredentialHeaderName(name) ||
    normalized === "cookie" ||
    normalized === "set-cookie" ||
    (options.sensitiveHeaderNames ?? []).some(
      (candidate) => candidate.toLowerCase() === normalized
    )
  );
}

function redactUnknown(
  value: unknown,
  options: ResolvedEvidenceOptions,
  seen = new WeakSet<object>()
): unknown {
  if (typeof value === "string") return redactText(value, options);
  if (
    value === null ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "undefined"
  ) {
    return value;
  }
  if (typeof value === "bigint" || typeof value === "symbol" || typeof value === "function") {
    return String(value);
  }
  if (seen.has(value)) return CIRCULAR;
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => redactUnknown(item, options, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    const storedKey = redactText(key, options);
    output[storedKey] =
      isSensitiveEvidenceBodyKey(key, options)
        ? REDACTED
        : redactUnknown(child, options, seen);
  }
  return output;
}

function redactUrl(url: string, options: ResolvedEvidenceOptions): string {
  const absolute = /^[a-z][a-z\d+.-]*:/i.test(url);
  try {
    const parsed = new URL(url, "https://evidence.invalid");
    if (parsed.username) parsed.username = REDACTED;
    if (parsed.password) parsed.password = REDACTED;
    const configured = new Set(
      options.sensitiveQueryNames.map((name) => name.toLowerCase())
    );
    for (const [name, value] of [...parsed.searchParams.entries()]) {
      const redactedValue = redactText(value, options);
      if (
        isCredentialQueryName(name) ||
        additionalSensitiveQueryKeys.has(name.toLowerCase()) ||
        configured.has(name.toLowerCase())
      ) {
        parsed.searchParams.set(name, REDACTED);
      } else if (redactedValue !== value) {
        parsed.searchParams.set(name, redactedValue);
      }
    }
    const serialized = absolute
      ? parsed.toString()
      : `${parsed.pathname}${parsed.search}${parsed.hash}`;
    return redactText(serialized, options);
  } catch {
    return redactText(url, options);
  }
}

function redactAndBoundHeaders(
  headers: Record<string, string>,
  options: ResolvedEvidenceOptions
): { headers: Record<string, string>; truncation?: EvidenceTruncation["headers"] } {
  const output: Record<string, string> = {};
  const truncatedValueNames: string[] = [];
  let omittedCount = 0;
  let storedCount = 0;

  for (const [name, rawValue] of Object.entries(headers)) {
    const storedName = redactText(name, options);
    if (
      storedCount >= options.maxHeaderCount ||
      bytes(storedName) > options.maxHeaderNameBytes ||
      Object.prototype.hasOwnProperty.call(output, storedName)
    ) {
      omittedCount += 1;
      continue;
    }
    const value =
      isSensitiveEvidenceHeaderName(name, options)
        ? REDACTED
        : redactText(rawValue, options);
    const bounded = truncateText(value, options.maxHeaderValueBytes);
    output[storedName] = bounded.value;
    storedCount += 1;
    if (bounded.truncation) truncatedValueNames.push(storedName);
  }

  const changed = omittedCount > 0 || truncatedValueNames.length > 0;
  return {
    headers: output,
    truncation: changed
      ? {
          originalCount: Object.keys(headers).length,
          storedCount,
          omittedCount,
          truncatedValueNames,
        }
      : undefined,
  };
}

function redactRequestBody(body: string, options: ResolvedEvidenceOptions): string {
  try {
    return JSON.stringify(redactUnknown(JSON.parse(body), options));
  } catch {
    return redactText(body, options);
  }
}

export function redactAndBoundValue(
  value: unknown,
  options: EvidenceOptions = {},
  maxBytes?: number
): BoundedValue {
  const resolved = resolveOptions(options);
  const redacted = redactUnknown(value, resolved);
  const serialized = JSON.stringify(redacted);
  const text = serialized === undefined ? String(redacted) : serialized;
  const bounded = truncateText(
    text,
    maxBytes ?? resolved.maxAssertionValueBytes
  );
  return bounded.truncation
    ? { value: bounded.value, truncation: bounded.truncation }
    : { value: redacted };
}

export function redactAndBoundRequest(
  request: TestRequestRecord,
  options: EvidenceOptions = {}
): TestRequestRecord {
  const resolved = resolveOptions(options);
  const headers = redactAndBoundHeaders(request.headers, resolved);
  const redactedUrl = redactUrl(request.url, resolved);
  const url = truncateText(redactedUrl, resolved.maxUrlBytes);
  const body =
    request.body === undefined
      ? undefined
      : truncateText(redactRequestBody(request.body, resolved), resolved.maxBodyBytes);
  const method = truncateText(
    redactText(request.method, resolved),
    resolved.maxMethodBytes
  );
  const truncation: EvidenceTruncation = {
    ...(method.truncation ? { method: method.truncation } : {}),
    ...(url.truncation ? { url: url.truncation } : {}),
    ...(body?.truncation ? { body: body.truncation } : {}),
    ...(headers.truncation ? { headers: headers.truncation } : {}),
  };
  return {
    method: method.value,
    url: url.value,
    headers: headers.headers,
    ...(body ? { body: body.value } : {}),
    ...(Object.keys(truncation).length > 0 ? { truncation } : {}),
  };
}

export function redactAndBoundResponse(
  response: TestResponseRecord,
  options: EvidenceOptions = {}
): TestResponseRecord {
  const resolved = resolveOptions(options);
  const headers = redactAndBoundHeaders(response.headers, resolved);
  const body = redactAndBoundValue(response.body, resolved, resolved.maxBodyBytes);
  const truncation: EvidenceTruncation = {
    ...(body.truncation ? { body: body.truncation } : {}),
    ...(headers.truncation ? { headers: headers.truncation } : {}),
  };
  return {
    status: response.status,
    headers: headers.headers,
    body: body.value,
    ...(Number.isSafeInteger(response.bodyBytes) && (response.bodyBytes ?? -1) >= 0
      ? { bodyBytes: response.bodyBytes }
      : {}),
    durationMs: response.durationMs,
    ...(Object.keys(truncation).length > 0 ? { truncation } : {}),
  };
}

export function redactAndBoundAssertions(
  assertions: readonly AssertionResult[],
  options: EvidenceOptions = {}
): AssertionResult[] {
  const resolved = resolveOptions(options);
  return assertions.map((assertion) => {
    const label = truncateText(
      redactText(assertion.label, resolved),
      resolved.maxLabelBytes
    );
    const expected = redactAndBoundValue(
      assertion.expected,
      resolved,
      resolved.maxAssertionValueBytes
    );
    const actual = redactAndBoundValue(
      assertion.actual,
      resolved,
      resolved.maxAssertionValueBytes
    );
    const message = truncateText(
      redactText(assertion.message, resolved),
      resolved.maxErrorBytes
    );
    return {
      ...assertion,
      label: label.value,
      expected: expected.value,
      actual: actual.value,
      message: message.value,
      ...(label.truncation || expected.truncation || actual.truncation || message.truncation
        ? {
            truncation: {
              ...(label.truncation ? { label: label.truncation } : {}),
              ...(expected.truncation ? { expected: expected.truncation } : {}),
              ...(actual.truncation ? { actual: actual.truncation } : {}),
              ...(message.truncation ? { message: message.truncation } : {}),
            },
          }
        : {}),
    };
  });
}

export function redactAndBoundError(
  error: string,
  options: EvidenceOptions = {}
): { value: string; truncation?: ValueTruncation } {
  const resolved = resolveOptions(options);
  return truncateText(redactText(error, resolved), resolved.maxErrorBytes);
}

export function redactAndBoundLabel(
  label: string,
  options: EvidenceOptions = {}
): { value: string; truncation?: ValueTruncation } {
  const resolved = resolveOptions(options);
  return truncateText(redactText(label, resolved), resolved.maxLabelBytes);
}
