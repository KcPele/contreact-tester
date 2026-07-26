import { describe, expect, test } from "vitest";
import { normalizeAssertion } from "./assertion-normalization";
import type { ApiAssertion, DeclarativeApiAssertion } from "./types";

function legacy(
  kind: ApiAssertion["kind"],
  patch: Partial<ApiAssertion> = {}
): ApiAssertion {
  return {
    id: `legacy-${kind}`,
    kind,
    label: kind,
    enabled: true,
    ...patch,
  };
}

describe("normalizeAssertion", () => {
  test.each([
    [legacy("status-equals", { expected: 201 }), { status: 201 }],
    [legacy("status-in", { expected: [200, 204] }), { statuses: [200, 204] }],
    [legacy("response-time-under", { expected: 500 }), { maxMs: 500 }],
    [legacy("header-exists", { path: "x-id" }), { name: "x-id" }],
    [legacy("header-equals", { path: "x-id", expected: "abc" }), { name: "x-id", value: "abc" }],
    [legacy("body-path-exists", { path: "data.id" }), { path: "data.id" }],
    [legacy("body-path-equals", { path: "data.id", expected: 7 }), { path: "data.id", value: 7 }],
    [legacy("body-path-type", { path: "data.id", expected: "integer" }), { path: "data.id", valueType: "integer" }],
    [legacy("body-schema", { expected: { type: "object" } }), { schema: { type: "object" } }],
  ])("migrates legacy %s records", (input, config) => {
    const normalized = normalizeAssertion(input);
    expect(normalized).toMatchObject({ ok: true, assertion: { config } });
    if (normalized.ok) {
      expect("path" in normalized.assertion).toBe(false);
      expect("expected" in normalized.assertion).toBe(false);
    }
  });

  test("accepts a strict advanced config without mutating it", () => {
    const input: DeclarativeApiAssertion = {
      id: "numeric",
      kind: "numeric-between",
      label: "range",
      enabled: true,
      config: {
        path: "data.value",
        min: 0,
        max: 10,
        inclusiveMin: true,
        inclusiveMax: false,
      },
    };
    const normalized = normalizeAssertion(input);

    expect(normalized).toEqual({ ok: true, assertion: input, migrated: false });
    expect(normalized.ok && normalized.assertion).not.toBe(input);
  });

  test.each([
    [
      { id: "unsafe", kind: "body-path-exists", label: "unsafe", enabled: true, config: { path: "data.__proto__.value" } },
      "path",
    ],
    [
      { id: "range", kind: "numeric-between", label: "range", enabled: true, config: { path: "value", min: 10, max: 1 } },
      "min",
    ],
    [
      { id: "regex", kind: "string-regex", label: "regex", enabled: true, config: { path: "value", pattern: "(a+)+$" } },
      "pattern",
    ],
    [
      { id: "regex", kind: "string-regex", label: "regex", enabled: true, config: { path: "value", pattern: "a*a*$" } },
      "pattern",
    ],
    [
      { id: "strict", kind: "status-class", label: "class", enabled: true, config: { class: 2, extra: true } },
      "config",
    ],
    [
      { id: "finite", kind: "numeric-gt", label: "finite", enabled: true, config: { path: "value", value: Number.POSITIVE_INFINITY } },
      "value",
    ],
    [
      { id: "root-dot", kind: "body-path-exists", label: "path", enabled: true, config: { path: "$." } },
      "path",
    ],
    [
      { id: "empty", kind: "array-contains-all", label: "empty", enabled: true, config: { path: "items", values: [] } },
      "values",
    ],
    [
      { id: "date", kind: "date-before", label: "date", enabled: true, config: { path: "createdAt", value: "not-a-date" } },
      "value",
    ],
    [
      { id: "window", kind: "date-within-window", label: "window", enabled: true, config: { path: "createdAt", start: "2026-07-27T00:00:00Z", end: "2026-07-26T00:00:00Z" } },
      "start",
    ],
  ])("rejects malformed or unsafe configs without throwing", (input, field) => {
    expect(() => normalizeAssertion(input)).not.toThrow();
    const normalized = normalizeAssertion(input);
    expect(normalized).toMatchObject({ ok: false });
    if (!normalized.ok) {
      expect(normalized.errors.some((error) => error.path.includes(field))).toBe(true);
    }
  });

  test("rejects unknown kinds and cyclic JSON values explicitly", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(normalizeAssertion({
      id: "unknown",
      kind: "does-not-exist",
      label: "unknown",
      enabled: true,
      config: {},
    })).toMatchObject({ ok: false });
    expect(normalizeAssertion({
      id: "cycle",
      kind: "body-path-equals",
      label: "cycle",
      enabled: true,
      config: { path: "data", value: cyclic },
    })).toMatchObject({ ok: false });
  });

  test("bounds very large JSON config values", () => {
    const normalized = normalizeAssertion({
      id: "large",
      kind: "body-path-equals",
      label: "large",
      enabled: true,
      config: { path: "data", value: "x".repeat(2_000_001) },
    });
    expect(normalized).toMatchObject({ ok: false });
  });
});
