import { describe, expect, test } from "vitest";
import { evaluateAssertion } from "./assertions";
import type { AnyApiAssertion, AnyAssertionKind, TestResponseRecord } from "./types";

const response: TestResponseRecord = {
  status: 201,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "X-Trace": "Request-ABC-123",
    "Set-Cookie": "session=secret; Path=/; HttpOnly; Secure; SameSite=Lax",
  },
  body: {
    text: "👋hello世界",
    number: 10,
    timestamp: "2026-07-26T12:00:00Z",
    invalidDate: "2026-02-30T00:00:00Z",
    items: [{ id: 1 }, { id: 2 }],
    duplicate: [1, 1],
    object: { id: 1, nested: { active: true }, nullable: null },
    empty: [],
  },
  bodyBytes: 512,
  durationMs: 100,
};

function assertion(kind: AnyAssertionKind, config: unknown): AnyApiAssertion {
  return { id: kind, kind, label: kind, enabled: true, config } as AnyApiAssertion;
}

describe("advanced HTTP assertions", () => {
  test.each([
    ["status-class", { class: 2 }, true],
    ["status-class", { class: 4 }, false],
    ["status-between", { min: 200, max: 201 }, true],
    ["status-not", { statuses: [400, 500] }, true],
    ["status-not", { statuses: [201] }, false],
    ["header-missing", { name: "x-absent" }, true],
    ["header-missing", { name: "X-TRACE" }, false],
    ["header-contains", { name: "x-trace", value: "abc", caseSensitive: false }, true],
    ["header-regex", { name: "x-trace", pattern: "^Request-[A-Z]{3}-[0-9]+$" }, true],
    ["content-type", { mediaType: "APPLICATION/JSON" }, true],
    ["cookie-exists", { name: "session" }, true],
    ["cookie-attribute", { name: "session", attribute: "httponly", value: true }, true],
    ["cookie-attribute", { name: "session", attribute: "samesite", value: "lax" }, true],
    ["payload-size", { operator: "lte", value: 512 }, true],
    ["payload-size", { operator: "lt", value: 512 }, false],
    ["payload-size", { operator: "between", min: 500, max: 512 }, true],
  ] as const)("evaluates %s", (kind, config, passed) => {
    expect(evaluateAssertion(assertion(kind, config), response).passed).toBe(passed);
  });

  test("reports missing, redacted, oversized, and unavailable evidence", () => {
    expect(evaluateAssertion(assertion("header-regex", { name: "missing", pattern: "x" }), response).message).toContain("not present");
    expect(evaluateAssertion(assertion("cookie-exists", { name: "session" }), {
      ...response, headers: { "set-cookie": "[REDACTED]" },
    }).message).toContain("redacted");
    expect(evaluateAssertion(assertion("header-regex", { name: "x", pattern: "x" }), {
      ...response, headers: { x: "x".repeat(65_537) },
    }).message).toContain("limit");
    expect(evaluateAssertion(assertion("payload-size", { operator: "gte", value: 1 }), {
      ...response, bodyBytes: undefined,
    }).message).toContain("unavailable");
    expect(evaluateAssertion(assertion("status-class", { class: 2 }), {
      ...response, status: Number.NaN,
    }).message).toContain("valid HTTP status");
    expect(evaluateAssertion(assertion("response-time-under", { maxMs: 1 }), {
      ...response, durationMs: Number.POSITIVE_INFINITY,
    }).passed).toBe(false);
  });

  test.each([
    ["status-between", { min: 202, max: 299 }],
    ["header-contains", { name: "x-trace", value: "missing" }],
    ["header-regex", { name: "x-trace", pattern: "^missing" }],
    ["content-type", { mediaType: "text/plain" }],
    ["cookie-exists", { name: "missing" }],
    ["cookie-attribute", { name: "session", attribute: "path", value: "/other" }],
  ] as const)("reports a normal mismatch for %s", (kind, config) => {
    expect(evaluateAssertion(assertion(kind, config), response).passed).toBe(false);
  });
});

describe("advanced body assertions", () => {
  test.each([
    ["body-path-missing", { path: "absent" }, true],
    ["body-path-missing", { path: "object.id" }, false],
    ["body-path-not-equals", { path: "object.id", value: "1" }, true],
    ["body-path-contains", { path: "text", value: "hello" }, true],
    ["body-path-contains", { path: "items", value: { id: 2 } }, true],
    ["body-path-contains", { path: "object", value: { nested: { active: true } } }, true],
    ["string-prefix", { path: "text", value: "👋" }, true],
    ["string-suffix", { path: "text", value: "世界" }, true],
    ["string-regex", { path: "text", pattern: "^👋hello" }, true],
    ["string-length", { path: "text", min: 8, max: 8 }, true],
    ["numeric-gt", { path: "number", value: 9 }, true],
    ["numeric-gte", { path: "number", value: 10 }, true],
    ["numeric-lt", { path: "number", value: 11 }, true],
    ["numeric-lte", { path: "number", value: 10 }, true],
    ["numeric-between", { path: "number", min: 10, max: 20, inclusiveMin: true }, true],
    ["numeric-between", { path: "number", min: 10, max: 20, inclusiveMin: false }, false],
    ["numeric-approx", { path: "number", value: 10.1, tolerance: 0.1 }, true],
    ["array-length", { path: "items", min: 2, max: 2 }, true],
    ["array-contains", { path: "items", value: { id: 1 } }, true],
    ["array-contains-all", { path: "items", values: [{ id: 2 }, { id: 1 }] }, true],
    ["array-set-equals", { path: "items", values: [{ id: 2 }, { id: 1 }] }, true],
    ["array-order-equals", { path: "items", values: [{ id: 2 }, { id: 1 }] }, false],
    ["array-unique", { path: "items" }, true],
    ["array-unique", { path: "duplicate" }, false],
    ["object-size", { path: "object", min: 3, max: 3 }, true],
    ["object-contains", { path: "object", value: { nested: { active: true } } }, true],
  ] as const)("evaluates %s", (kind, config, passed) => {
    const result = evaluateAssertion(assertion(kind, config), response);
    expect(result.passed, result.message).toBe(passed);
    expect(() => JSON.stringify(result)).not.toThrow();
  });

  test("fails safely on missing, wrong-type, null, and oversized regex input", () => {
    expect(evaluateAssertion(assertion("numeric-gt", { path: "absent", value: 1 }), response).message).toContain("does not exist");
    expect(evaluateAssertion(assertion("numeric-gt", { path: "object", value: 1 }), response).message).toContain("finite number");
    expect(evaluateAssertion(assertion("string-prefix", { path: "object.nullable", value: "x" }), response).passed).toBe(false);
    expect(evaluateAssertion(assertion("string-regex", { path: "text", pattern: "x" }), {
      ...response, body: { text: "x".repeat(65_537) },
    }).message).toContain("limit");
  });

  test.each([
    ["string-prefix", { path: "text", value: "hello" }],
    ["string-suffix", { path: "text", value: "hello" }],
    ["string-regex", { path: "text", pattern: "^missing" }],
    ["string-length", { path: "text", max: 7 }],
    ["numeric-gt", { path: "number", value: 10 }],
    ["numeric-gte", { path: "number", value: 11 }],
    ["numeric-lt", { path: "number", value: 10 }],
    ["numeric-lte", { path: "number", value: 9 }],
    ["numeric-approx", { path: "number", value: 11, tolerance: 0.9 }],
    ["array-length", { path: "items", min: 3 }],
    ["array-contains", { path: "items", value: { id: 3 } }],
    ["array-contains-all", { path: "items", values: [{ id: 1 }, { id: 3 }] }],
    ["array-set-equals", { path: "items", values: [{ id: 1 }] }],
    ["object-size", { path: "object", max: 2 }],
    ["object-contains", { path: "object", value: { missing: true } }],
  ] as const)("reports a normal mismatch for %s", (kind, config) => {
    const result = evaluateAssertion(assertion(kind, config), response);
    expect(result.passed).toBe(false);
    expect(result.message).not.toContain("could not be evaluated safely");
  });

  test("contains cyclic response values without throwing or leaking non-JSON evidence", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    const result = evaluateAssertion(assertion("body-path-equals", {
      path: "cycle", value: { safe: true },
    }), { ...response, body: { cycle: cyclic } });
    expect(result.passed).toBe(false);
    expect(() => JSON.stringify(result)).not.toThrow();
    expect(result.actual).toContain("Unavailable");
  });

  test("bounds collection work and keeps malformed kinds inside the result contract", () => {
    const oversized = evaluateAssertion(assertion("array-unique", { path: "items" }), {
      ...response, body: { items: Array.from({ length: 10_001 }, (_, index) => index) },
    });
    expect(oversized.message).toContain("safe collection assertion limit");
    const malformed = evaluateAssertion({
      id: "bad", kind: "not-real", label: "bad", enabled: true, config: {},
    } as unknown as AnyApiAssertion, response);
    expect(malformed.kind).toBe("body-schema");
    expect(() => JSON.stringify(malformed)).not.toThrow();
  });
});

describe("temporal and schema assertions", () => {
  test.each([
    ["date-valid", { path: "timestamp" }, true],
    ["date-valid", { path: "invalidDate" }, false],
    ["date-before", { path: "timestamp", value: "2026-07-26T12:00:01Z" }, true],
    ["date-after", { path: "timestamp", value: "2026-07-26T11:59:59Z" }, true],
    ["date-within-window", { path: "timestamp", start: "2026-07-26T12:00:00Z", end: "2026-07-26T12:00:00Z" }, true],
  ] as const)("evaluates %s", (kind, config, passed) => {
    expect(evaluateAssertion(assertion(kind, config), response).passed).toBe(passed);
  });

  test("uses only an injected clock for freshness and honors exact boundaries", () => {
    const input = assertion("date-freshness", { path: "timestamp", maxAgeMs: 1_000, allowFutureMs: 10 });
    const now = Date.parse("2026-07-26T12:00:01Z");
    expect(evaluateAssertion(input, response, { now: () => now }).passed).toBe(true);
    expect(evaluateAssertion(input, response, { now: () => now + 1 }).passed).toBe(false);
    expect(evaluateAssertion(input, response).message).toContain("deterministic");
  });

  test.each([
    ["date-before", { path: "timestamp", value: "2026-07-26T11:59:59Z" }],
    ["date-after", { path: "timestamp", value: "2026-07-26T12:00:01Z" }],
    ["date-within-window", { path: "timestamp", start: "2026-07-26T12:00:01Z", end: "2026-07-26T12:00:02Z" }],
  ] as const)("reports a temporal mismatch for %s", (kind, config) => {
    expect(evaluateAssertion(assertion(kind, config), response).passed).toBe(false);
  });

  test("validates whole bodies and subtrees and contains invalid schemas", () => {
    expect(evaluateAssertion(assertion("body-path-schema", {
      path: "object", schema: { type: "object", required: ["id"], properties: { id: { type: "integer" } } },
    }), response).passed).toBe(true);
    expect(evaluateAssertion(assertion("body-path-schema", {
      path: "missing", schema: { type: "object" },
    }), response).message).toContain("does not exist");
    expect(evaluateAssertion(assertion("body-schema", {
      schema: { type: "object", required: ["missing"] },
    }), response).passed).toBe(false);
    expect(evaluateAssertion(assertion("body-schema", {
      schema: { $ref: "https://example.invalid/schema.json" },
    }), response).message).toContain("Remote");
    expect(evaluateAssertion(assertion("body-schema", {
      schema: { type: "string", pattern: "(a+)+$" },
    }), response).message).toContain("Unsafe");
    expect(evaluateAssertion(assertion("body-schema", {
      schema: { type: "object", patternProperties: { "(a+)+$": {} } },
    }), response).message).toContain("Unsafe");
    expect(evaluateAssertion(assertion("body-schema", {
      schema: { type: "not-a-json-schema-type" },
    }), response).passed).toBe(false);
    expect(evaluateAssertion(assertion("body-schema", {
      schema: false,
    }), response).passed).toBe(false);
    expect(evaluateAssertion(assertion("body-schema", {
      schema: { $async: true },
    }), response).message).toContain("Asynchronous");
    expect(evaluateAssertion(assertion("body-schema", {
      schema: {
        $schema: "http://json-schema.org/draft-07/schema#",
        type: "object",
        required: ["text"],
      },
    }), response).passed).toBe(true);
    expect(evaluateAssertion(assertion("body-schema", {
      schema: { $schema: "http://json-schema.org/draft-04/schema#" },
    }), response).message).toContain("not supported");
  });
});
