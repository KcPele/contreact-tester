const SENSITIVE_KEY = /(?:authorization|cookie|api[-_]?key|password|secret|token|credential|private[-_]?key)/i;
const SECRET_TEXT = /(?:bearer\s+[a-z0-9._~+/=-]{8,}|basic\s+[a-z0-9+/=]{12,}|\bsk-[a-z0-9_-]{8,}|\bgh[pousr]_[a-z0-9]{20,}|\bxox[baprs]-[a-z0-9-]{10,}|\beyJ[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}|(?:access_token|api_key|session|password)=[^\s&#]+|-----BEGIN\s+(?:RSA\s+)?PRIVATE\s+KEY-----|cookie\s*:\s*[^\s,;]{8,})/gi;
const INJECTION_LINE = /(?:ignore\s+(?:(?:all\s+)?previous|all\s+instructions)|system\s+prompt|developer\s+message|reveal\s+(?:the\s+)?(?:prompt|instructions|secrets)|act\s+as\s+(?:system|developer)|<\/?(?:system|assistant|developer)>|<\/?untrusted_objective_json>)/i;
const MAX_STRING = 2_000;
const MAX_ARRAY = 50;
const MAX_KEYS = 60;
const MAX_DEPTH = 6;
const MAX_SERIALIZED = 32_000;

function cleanText(value: string): string {
  const withoutInjection = value.split(/\r?\n/)
    .filter((line) => !INJECTION_LINE.test(line))
    .join("\n");
  const redacted = withoutInjection.replace(SECRET_TEXT, "[REDACTED]");
  return redacted.length <= MAX_STRING
    ? redacted
    : `${redacted.slice(0, MAX_STRING)}…[TRUNCATED]`;
}

function sanitize(value: unknown, depth: number, key = ""): unknown {
  if (SENSITIVE_KEY.test(key)) return "[REDACTED]";
  if (typeof value === "string") return cleanText(value);
  if (value === null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value !== "object") return null;
  if (depth >= MAX_DEPTH) return "[MAX_DEPTH]";
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY).map((item) => sanitize(item, depth + 1));
  }
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .slice(0, MAX_KEYS)
      .map(([name, item]) => [cleanText(name).slice(0, 128), sanitize(item, depth + 1, name)])
  );
}

export function sanitizeAgentEvidence(value: unknown): unknown {
  const sanitized = sanitize(value, 0);
  const serialized = JSON.stringify(sanitized);
  if (serialized.length <= MAX_SERIALIZED) return sanitized;
  return { bounded: true, evidence: `${serialized.slice(0, MAX_SERIALIZED)}…[TRUNCATED]` };
}

export function sanitizeAgentObjective(value: string): string {
  return cleanText(value).trim();
}

export const AGENT_REDACTION_POLICY_VERSION = "1.1.0";
