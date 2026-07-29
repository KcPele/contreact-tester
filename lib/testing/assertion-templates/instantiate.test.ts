import { describe, expect, it } from "vitest";
import { normalizeAssertion } from "../assertion-normalization";
import { evaluateAssertion } from "../assertions";
import type { TestResponseRecord } from "../types";
import { instantiateAssertionTemplates, listAssertionTemplates } from "./index";

const selection = [
  { templateId: "protocol.json-content", enabled: true },
  { templateId: "observability.request-id", enabled: false },
  { templateId: "cors.allow-origin", inputs: { allowedOrigin: "https://app.example" } },
  { templateId: "cookie.http-only", inputs: { cookieName: "session_id" } },
  { templateId: "budget.latency", inputs: { maxMs: 750 } },
  { templateId: "budget.payload", inputs: { maxBytes: 1_048_576 } },
  { templateId: "collection.unique-items", inputs: { path: "data.items" } },
  { templateId: "temporal.freshness", inputs: { path: "data.updatedAt", maxAgeMs: 60_000 } },
  { templateId: "resource.identifier-format", inputs: {
    path: "data.id", pattern: "^[A-Za-z0-9_-]+$",
  } },
] as const;

describe("instantiateAssertionTemplates", () => {
  it("instantiates and normalizes every catalogue entry when requirements are configured", () => {
    const templates = listAssertionTemplates();
    const selections = templates.map((template) => ({
      templateId: template.id,
      inputs: Object.fromEntries(template.inputs.flatMap((input) => {
        if (input.defaultValue !== undefined) return [];
        if (!input.required) return [];
        const value = input.kind === "body-path" ? "data.value"
          : input.kind === "cookie-name" ? "session_id"
            : input.kind === "header-name" ? "x-client-visible"
              : input.kind === "integer" ? Math.max(input.minimum ?? 0, 1)
                : input.kind === "origin" ? "https://app.example"
                  : input.kind === "regex" ? "^[A-Za-z0-9_-]+$"
                    : input.options?.[0];
        return [[input.key, value]];
      })),
    }));
    const result = instantiateAssertionTemplates({ namespace: "complete-catalogue", selections });
    expect(result).toMatchObject({ ok: true, skipped: [] });
    if (!result.ok) return;
    expect(result.assertions).toHaveLength(templates.length);
    expect(result.assertions.every((assertion) => normalizeAssertion(assertion).ok)).toBe(true);
  });

  it("creates normalized independently enabled assertions with stable order-independent IDs", () => {
    const first = instantiateAssertionTemplates({ namespace: "test-case-a", selections: selection });
    const second = instantiateAssertionTemplates({
      namespace: "test-case-a", selections: [...selection].reverse(),
    });
    expect(first.ok).toBe(true);
    expect(second).toEqual(first);
    if (!first.ok) return;
    expect(first.assertions).toHaveLength(selection.length);
    expect(first.assertions.map((assertion) => assertion.id))
      .toEqual(second.ok ? second.assertions.map((assertion) => assertion.id) : []);
    expect(first.assertions.every((assertion) => normalizeAssertion(assertion).ok)).toBe(true);
    expect(first.assertions.find((assertion) => assertion.kind === "header-exists")?.enabled)
      .toBe(false);
    expect(Object.isFrozen(first.assertions)).toBe(true);
    expect(Object.isFrozen(first.assertions[0].config)).toBe(true);
  });

  it("returns visible skips for missing requirements and unsupported assertion kinds", () => {
    const result = instantiateAssertionTemplates({
      namespace: "case-a",
      supportedKinds: ["content-type"],
      selections: [
        { templateId: "cors.allow-origin" },
        { templateId: "protocol.json-content" },
        { templateId: "budget.latency", inputs: { maxMs: 500 } },
      ],
    });
    expect(result).toMatchObject({
      ok: true,
      assertions: [{ kind: "content-type" }],
      skipped: [
        { templateId: "budget.latency", code: "unsupported-kind" },
        { templateId: "cors.allow-origin", code: "missing-input", missingInputs: ["allowedOrigin"] },
      ],
    });
  });

  it.each([
    ["duplicate selection", [
      { templateId: "protocol.json-content" }, { templateId: "protocol.json-content" },
    ]],
    ["unsafe prototype path", [{
      templateId: "collection.unique-items", inputs: { path: "data.__proto__.items" },
    }]],
    ["credential-bearing body path", [{
      templateId: "resource.identifier-type", inputs: { path: "data.password" },
    }]],
    ["unsafe regex", [{
      templateId: "resource.identifier-format", inputs: { path: "data.id", pattern: "(a+)+" },
    }]],
    ["huge header", [{
      templateId: "cors.expose-header", inputs: { exposedHeader: "x".repeat(2_000) },
    }]],
    ["invalid latency budget", [{ templateId: "budget.latency", inputs: { maxMs: -1 } }]],
    ["invalid payload budget", [{ templateId: "budget.payload", inputs: { maxBytes: 1.5 } }]],
    ["secret-like value", [{
      templateId: "cors.allow-origin", inputs: { allowedOrigin: "https://app.example/?api_key=secret-value" },
    }]],
  ])("rejects %s without partial assertions", (_name, selections) => {
    const result = instantiateAssertionTemplates({ namespace: "case-a", selections });
    expect(result).toMatchObject({ ok: false, errors: expect.any(Array) });
    if (!result.ok) expect(result.errors.length).toBeGreaterThan(0);
  });

  it("accepts bounded Unicode paths and detaches immutable output from caller inputs", () => {
    const inputs = { path: "data.名前" };
    const request = {
      namespace: "case-unicode",
      selections: [{ templateId: "resource.identifier-type", inputs }],
    };
    const result = instantiateAssertionTemplates(request);
    inputs.path = "changed";
    expect(result).toMatchObject({
      ok: true,
      assertions: [{ config: { path: "data.名前", valueType: "string" } }],
    });
    expect(Object.isFrozen(result)).toBe(true);
  });

  it("keeps assertion identity stable when a template is reconfigured", () => {
    const instantiate = (maxMs: number) => instantiateAssertionTemplates({
      namespace: "case-budget",
      selections: [{ templateId: "budget.latency", inputs: { maxMs } }],
    });
    const before = instantiate(500);
    const after = instantiate(1_000);
    expect(before).toMatchObject({ ok: true, assertions: [{ config: { maxMs: 500 } }] });
    expect(after).toMatchObject({ ok: true, assertions: [{ config: { maxMs: 1_000 } }] });
    if (before.ok && after.ok) expect(after.assertions[0].id).toBe(before.assertions[0].id);
  });

  it("uses injective identities across namespaces that collide under the legacy hash", () => {
    const instantiate = (namespace: string) => instantiateAssertionTemplates({
      namespace,
      selections: [{ templateId: "budget.latency", inputs: { maxMs: 500 } }],
    });
    const first = instantiate("gb61on6hcvud");
    const second = instantiate("crmx0zqd43ip");
    if (first.ok && second.ok) expect(first.assertions[0].id).not.toBe(second.assertions[0].id);
  });

  it("does not treat header substrings as complete tokens or directives", () => {
    const checks = [
      ["cache.no-cache", {}, { "cache-control": "x-no-cache" }],
      ["cors.expose-header", { exposedHeader: "x-id" }, {
        "access-control-expose-headers": "x-id-extra",
      }],
      ["cors.vary-origin", {}, { vary: "x-origin" }],
    ] as const;
    for (const [templateId, inputs, headers] of checks) {
      const result = instantiateAssertionTemplates({
        namespace: `false-positive-${templateId}`,
        selections: [{ templateId, inputs }],
      });
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      const response: TestResponseRecord = {
        status: 200, headers, body: null, durationMs: 1,
      };
      expect(evaluateAssertion(result.assertions[0], response).passed).toBe(false);
    }
  });

  it("matches complete comma-delimited header tokens case-insensitively", () => {
    const checks = [
      ["cache.no-cache", {}, { "cache-control": "private, No-Cache" }],
      ["cache.no-store", {}, { "cache-control": "public, NO-STORE, max-age=0" }],
      ["cors.expose-header", { exposedHeader: "x-id" }, {
        "access-control-expose-headers": "X-Trace, X-ID",
      }],
      ["cors.vary-origin", {}, { vary: "Accept-Encoding, ORIGIN" }],
    ] as const;
    for (const [templateId, inputs, headers] of checks) {
      const result = instantiateAssertionTemplates({
        namespace: `token-match-${templateId}`,
        selections: [{ templateId, inputs }],
      });
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(evaluateAssertion(result.assertions[0], {
        status: 200, headers, body: null, durationMs: 1,
      }).passed).toBe(true);
    }
  });

  it("rejects unknown templates, unknown inputs, unsafe namespaces, and prototype input keys", () => {
    const polluted = Object.create(null) as Record<string, unknown>;
    polluted.__proto__ = "unsafe";
    for (const request of [
      { namespace: "case-a", selections: [{ templateId: "missing.template" }] },
      { namespace: "case-a", selections: [{ templateId: "protocol.json-content", inputs: { extra: true } }] },
      { namespace: "../case-a", selections: [{ templateId: "protocol.json-content" }] },
      { namespace: "sk-never-send-this-value", selections: [{ templateId: "protocol.json-content" }] },
      { namespace: "case-a", selections: [{ templateId: "sk-never-send-this-value" }] },
      { namespace: "case-a", selections: [{ templateId: "protocol.json-content", inputs: polluted }] },
      { namespace: "case-a", supportedKinds: Array(65).fill("content-type"), selections: [] },
      { namespace: "case-a", selections: [{
        templateId: "cors.allow-origin", inputs: { allowedOrigin: "\r\nhttps://app.example" },
      }] },
      { namespace: "case-a", selections: [{
        templateId: "resource.identifier-type", inputs: { path: "data.id\nset-cookie" },
      }] },
      { namespace: "case-a", selections: [{
        templateId: "cors.expose-header", inputs: { exposedHeader: "set-cookie" },
      }] },
    ]) {
      expect(instantiateAssertionTemplates(request)).toMatchObject({ ok: false });
    }
  });

  it("bounds reflected error paths and converts hostile proxies into safe validation errors", () => {
    const unsafeKey = `api_key=${"x".repeat(5_000)}`;
    const result = instantiateAssertionTemplates({
      namespace: "case-a",
      selections: [{ templateId: "protocol.json-content", inputs: { [unsafeKey]: true } }],
    });
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).not.toContain(unsafeKey);

    const proxy = new Proxy({}, { ownKeys: () => { throw new Error("do not reflect me"); } });
    expect(() => instantiateAssertionTemplates(proxy)).not.toThrow();
    expect(instantiateAssertionTemplates(proxy)).toMatchObject({
      ok: false,
      errors: [{ path: "request", message: "Request could not be inspected safely." }],
    });
  });
});
