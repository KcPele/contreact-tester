import { defineTemplate, input } from "./internal";

function commaTokenPattern(token: string): string {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [
    `^${escaped}$`, `^${escaped},`, `^${escaped}, `,
    `,${escaped},`, `, ${escaped},`, `,${escaped}$`, `, ${escaped}$`,
  ].join("|");
}

function headerExists(
  id: string,
  category: "cache" | "lifecycle" | "observability" | "rate-limit" | "security",
  title: string,
  description: string,
  name: string
) {
  return defineTemplate({
    id, category, title, description,
    assertionKind: "header-exists",
    inputs: [],
    build: () => ({ name }),
  });
}

const cookieNameInput = input({
  key: "cookieName",
  label: "Cookie name",
  description: "Name of the response cookie whose retained attributes should be checked.",
  kind: "cookie-name",
  required: true,
});

export const HTTP_ASSERTION_TEMPLATES = [
  defineTemplate({
    id: "budget.latency",
    category: "budget",
    title: "Response latency budget",
    description: "Require the response to complete below a configured millisecond ceiling.",
    assertionKind: "response-time-under",
    inputs: [input({
      key: "maxMs", label: "Maximum latency (ms)",
      description: "Exclusive response-time ceiling in milliseconds.",
      kind: "integer", required: true, minimum: 1, maximum: 300_000,
    })],
    build: ({ maxMs }) => ({ maxMs: maxMs as number }),
  }),
  defineTemplate({
    id: "budget.payload",
    category: "budget",
    title: "Response payload budget",
    description: "Require the retained payload byte count not to exceed a configured ceiling.",
    assertionKind: "payload-size",
    inputs: [input({
      key: "maxBytes", label: "Maximum payload bytes",
      description: "Inclusive response payload ceiling in bytes.",
      kind: "integer", required: true, minimum: 0, maximum: 104_857_600,
    })],
    build: ({ maxBytes }) => ({ operator: "lte", value: maxBytes as number }),
  }),
  defineTemplate({
    id: "cache.no-cache",
    category: "cache",
    title: "Response requires revalidation",
    description: "Require Cache-Control to include the no-cache directive as a complete token.",
    assertionKind: "header-regex",
    inputs: [],
    build: () => ({ name: "cache-control", pattern: commaTokenPattern("no-cache"), flags: "i" }),
  }),
  defineTemplate({
    id: "cache.no-store",
    category: "cache",
    title: "Response forbids storage",
    description: "Require Cache-Control to include the no-store directive as a complete token.",
    assertionKind: "header-regex",
    inputs: [],
    build: () => ({ name: "cache-control", pattern: commaTokenPattern("no-store"), flags: "i" }),
  }),
  headerExists("cache.etag", "cache", "Response has an entity tag",
    "Require an ETag header for cache validation.", "etag"),
  defineTemplate({
    id: "cookie.exists",
    category: "cookie",
    title: "Response cookie exists",
    description: "Require a named cookie in retained Set-Cookie evidence.",
    assertionKind: "cookie-exists",
    inputs: [cookieNameInput],
    build: ({ cookieName }) => ({ name: cookieName as string }),
  }),
  defineTemplate({
    id: "cookie.http-only",
    category: "cookie",
    title: "Response cookie is HttpOnly",
    description: "Require the HttpOnly flag on a named response cookie.",
    assertionKind: "cookie-attribute",
    inputs: [cookieNameInput],
    build: ({ cookieName }) => ({
      name: cookieName as string, attribute: "httponly", value: true,
    }),
  }),
  defineTemplate({
    id: "cookie.same-site",
    category: "cookie",
    title: "Response cookie has SameSite",
    description: "Require a configured SameSite policy on a named response cookie.",
    assertionKind: "cookie-attribute",
    inputs: [
      cookieNameInput,
      input({
        key: "sameSite", label: "SameSite policy",
        description: "Expected SameSite policy token.",
        kind: "enum", required: true, options: ["strict", "lax", "none"],
      }),
    ],
    build: ({ cookieName, sameSite }) => ({
      name: cookieName as string, attribute: "samesite", value: sameSite as string,
    }),
  }),
  defineTemplate({
    id: "cookie.secure",
    category: "cookie",
    title: "Response cookie is Secure",
    description: "Require the Secure flag on a named response cookie.",
    assertionKind: "cookie-attribute",
    inputs: [cookieNameInput],
    build: ({ cookieName }) => ({
      name: cookieName as string, attribute: "secure", value: true,
    }),
  }),
  defineTemplate({
    id: "cors.allow-credentials",
    category: "cors",
    title: "CORS credentials are allowed",
    description: "Require Access-Control-Allow-Credentials to be true.",
    assertionKind: "header-equals",
    inputs: [],
    build: () => ({ name: "access-control-allow-credentials", value: "true" }),
  }),
  defineTemplate({
    id: "cors.allow-origin",
    category: "cors",
    title: "CORS origin is allowed",
    description: "Require Access-Control-Allow-Origin to match a configured origin.",
    assertionKind: "header-equals",
    inputs: [input({
      key: "allowedOrigin", label: "Allowed origin",
      description: "Exact HTTP(S) origin or wildcard accepted by the endpoint.",
      kind: "origin", required: true,
    })],
    build: ({ allowedOrigin }) => ({
      name: "access-control-allow-origin", value: allowedOrigin as string,
    }),
  }),
  defineTemplate({
    id: "cors.expose-header",
    category: "cors",
    title: "CORS exposes a response header",
    description: "Require Access-Control-Expose-Headers to include one configured complete token.",
    assertionKind: "header-regex",
    inputs: [input({
      key: "exposedHeader", label: "Exposed header",
      description: "Response header name that browser clients must be able to read.",
      kind: "header-name", required: true, maximumLength: 24,
    })],
    build: ({ exposedHeader }) => ({
      name: "access-control-expose-headers",
      pattern: commaTokenPattern(exposedHeader as string),
      flags: "i",
    }),
  }),
  defineTemplate({
    id: "cors.vary-origin",
    category: "cors",
    title: "CORS response varies by origin",
    description: "Require Vary to include Origin as a complete token.",
    assertionKind: "header-regex",
    inputs: [],
    build: () => ({ name: "vary", pattern: commaTokenPattern("origin"), flags: "i" }),
  }),
  headerExists("lifecycle.deprecation", "lifecycle", "Deprecation is declared",
    "Require a Deprecation header on a retiring operation.", "deprecation"),
  headerExists("lifecycle.link", "lifecycle", "Lifecycle documentation is linked",
    "Require a Link header for migration or successor documentation.", "link"),
  headerExists("lifecycle.sunset", "lifecycle", "Sunset is declared",
    "Require a Sunset header on a scheduled retirement.", "sunset"),
  headerExists("observability.correlation-id", "observability", "Correlation ID is returned",
    "Require an X-Correlation-ID response header.", "x-correlation-id"),
  headerExists("observability.request-id", "observability", "Request ID is returned",
    "Require an X-Request-ID response header.", "x-request-id"),
  headerExists("observability.trace-id", "observability", "Trace context is returned",
    "Require a Traceparent response header.", "traceparent"),
  defineTemplate({
    id: "protocol.json-content",
    category: "protocol",
    title: "Response is JSON",
    description: "Require the JSON media type while ignoring charset parameters.",
    assertionKind: "content-type",
    inputs: [],
    build: () => ({ mediaType: "application/json" }),
  }),
  defineTemplate({
    id: "protocol.problem-json",
    category: "protocol",
    title: "Error response is problem JSON",
    description: "Require the standard problem-details JSON media type.",
    assertionKind: "content-type",
    inputs: [],
    build: () => ({ mediaType: "application/problem+json" }),
  }),
  headerExists("rate-limit.limit", "rate-limit", "Rate limit is declared",
    "Require a RateLimit-Limit response header.", "ratelimit-limit"),
  headerExists("rate-limit.remaining", "rate-limit", "Rate limit remainder is declared",
    "Require a RateLimit-Remaining response header.", "ratelimit-remaining"),
  headerExists("rate-limit.reset", "rate-limit", "Rate limit reset is declared",
    "Require a RateLimit-Reset response header.", "ratelimit-reset"),
  headerExists("security.content-security-policy", "security", "Content Security Policy is present",
    "Require a Content-Security-Policy response header.", "content-security-policy"),
  headerExists("security.frame-options", "security", "Frame embedding policy is present",
    "Require an X-Frame-Options response header.", "x-frame-options"),
  headerExists("security.hsts", "security", "Strict transport security is present",
    "Require a Strict-Transport-Security response header.", "strict-transport-security"),
  defineTemplate({
    id: "security.no-sniff",
    category: "security",
    title: "MIME sniffing is disabled",
    description: "Require X-Content-Type-Options to be nosniff.",
    assertionKind: "header-equals",
    inputs: [],
    build: () => ({ name: "x-content-type-options", value: "nosniff" }),
  }),
  headerExists("security.referrer-policy", "security", "Referrer policy is present",
    "Require a Referrer-Policy response header.", "referrer-policy"),
] as const;
