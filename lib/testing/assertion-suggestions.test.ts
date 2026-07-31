import { describe, expect, it } from "vitest";
import { applyBulkAssertionEdit, describeBulkEdit } from "./assertion-bulk";
import {
  latencyBudgetFor,
  promoteActualToExpected,
  suggestAssertions,
} from "./assertion-suggestions";
import type { ApiTestCase, DeclarativeApiAssertion, TestResponseRecord } from "./types";

function response(overrides: Partial<TestResponseRecord> = {}): TestResponseRecord {
  return {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8", etag: 'W/"12"' },
    body: {
      id: "3f8b0a1c-1d0e-4f2b-9c7a-2b6d5e4f8a90",
      published: true,
      views: 12,
      createdAt: "2026-07-31T10:00:00Z",
      title: "Hello",
    },
    durationMs: 120,
    ...overrides,
  };
}

function kindsFor(input: Parameters<typeof suggestAssertions>[0]) {
  return suggestAssertions(input).map((suggestion) => suggestion.assertion.kind);
}

describe("latency budgets", () => {
  it("adds headroom and rounds to a value a human would type", () => {
    expect(latencyBudgetFor(120)).toBe(400);
    expect(latencyBudgetFor(1_200)).toBe(2_500);
    expect(latencyBudgetFor(20_000)).toBe(40_000);
  });
});

describe("suggestions", () => {
  it("proposes the observed status and content type", () => {
    const suggestions = suggestAssertions({ response: response() });
    expect(suggestions[0].assertion).toMatchObject({
      kind: "status-equals",
      config: { status: 200 },
    });
    expect(suggestions.some((entry) => entry.assertion.kind === "content-type")).toBe(true);
  });

  it("asserts type rather than value for volatile fields", () => {
    const suggestions = suggestAssertions({ response: response() });
    const byPath = new Map(
      suggestions.map((entry) => [
        (entry.assertion.config as { path?: string }).path,
        entry.assertion.kind,
      ])
    );
    expect(byPath.get("id")).toBe("body-path-type");
    expect(byPath.get("createdAt")).toBe("date-valid");
    expect(byPath.get("published")).toBe("body-path-equals");
    expect(byPath.get("views")).toBe("body-path-equals");
  });

  it("credits the coverage dimension a suggestion would close", () => {
    const suggestions = suggestAssertions({ response: response() });
    const equality = suggestions.find(
      (entry) => entry.assertion.kind === "body-path-equals"
    );
    expect(equality?.dimension).toBe("dataIntegrity");
    expect(
      suggestions.find((entry) => entry.assertion.kind === "response-time-under")?.dimension
    ).toBe("performance");
  });

  it("marks a suggestion already present on the case", () => {
    const suggestions = suggestAssertions({
      response: response(),
      existing: [
        {
          id: "existing",
          kind: "status-equals",
          label: "Status is 200",
          enabled: true,
          config: { status: 200 },
        },
      ],
    });
    expect(suggestions[0].alreadyPresent).toBe(true);
    expect(suggestions[1].alreadyPresent).toBe(false);
  });

  it("suggests an array length for a list response", () => {
    const kinds = kindsFor({ response: response({ body: [{ id: 1 }, { id: 2 }] }) });
    expect(kinds).toContain("array-length");
  });

  it("bounds how many body suggestions a large payload produces", () => {
    const body: Record<string, boolean> = {};
    for (let index = 0; index < 100; index += 1) body[`field${index}`] = true;
    const suggestions = suggestAssertions({
      response: response({ body }),
      maxBodySuggestions: 5,
    });
    expect(
      suggestions.filter((entry) => entry.assertion.kind === "body-path-equals")
    ).toHaveLength(5);
  });

  it("is deterministic and free of duplicates", () => {
    const first = suggestAssertions({ response: response(), seed: "case-1" });
    const second = suggestAssertions({ response: response(), seed: "case-1" });
    expect(first).toEqual(second);
    expect(new Set(first.map((entry) => entry.id)).size).toBe(first.length);
  });
});

describe("promotion", () => {
  const bodyPath: DeclarativeApiAssertion = {
    id: "a-1",
    kind: "body-path-exists",
    label: "total exists",
    enabled: true,
    config: { path: "total" },
  };

  it("narrows an existence check into an equality", () => {
    const promoted = promoteActualToExpected(bodyPath, 42);
    expect(promoted).toMatchObject({
      ok: true,
      assertion: { kind: "body-path-equals", config: { path: "total", value: 42 } },
    });
  });

  it("updates an existing expectation and reports whether anything changed", () => {
    const equals: DeclarativeApiAssertion = {
      id: "a-2",
      kind: "body-path-equals",
      label: "total is 1",
      enabled: true,
      config: { path: "total", value: 1 },
    };
    expect(promoteActualToExpected(equals, 1)).toMatchObject({ ok: true, changed: false });
    expect(promoteActualToExpected(equals, 2)).toMatchObject({ ok: true, changed: true });
  });

  it("re-derives a latency budget rather than pinning the observed time", () => {
    const timing: DeclarativeApiAssertion = {
      id: "a-3",
      kind: "response-time-under",
      label: "fast",
      enabled: true,
      config: { maxMs: 100 },
    };
    const promoted = promoteActualToExpected(timing, 300);
    expect(promoted).toMatchObject({ ok: true, assertion: { config: { maxMs: 600 } } });
  });

  it("refuses a kind with nothing to promote", () => {
    const schema: DeclarativeApiAssertion = {
      id: "a-4",
      kind: "array-unique",
      label: "unique",
      enabled: true,
      config: { path: "items" },
    };
    expect(promoteActualToExpected(schema, [])).toMatchObject({ ok: false });
  });
});

describe("bulk edits", () => {
  function testCase(id: string, assertions: DeclarativeApiAssertion[] = []): ApiTestCase {
    return {
      id,
      endpointId: "endpoint-1",
      name: `case ${id}`,
      enabled: true,
      requestVariant: "default",
      assertions,
      source: "manual",
      createdAt: "2026-07-01T00:00:00.000Z",
      updatedAt: "2026-07-01T00:00:00.000Z",
    };
  }

  const budget: DeclarativeApiAssertion = {
    id: "template",
    kind: "response-time-under",
    label: "Responds under 2000ms",
    enabled: true,
    config: { maxMs: 2_000 },
  };

  it("adds an assertion across a selection with per-case ids", () => {
    const result = applyBulkAssertionEdit(
      [testCase("a"), testCase("b")],
      { kind: "add", assertion: budget },
      { now: "2026-07-31T00:00:00.000Z" }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changedCases).toBe(2);
    const ids = result.cases.map((entry) => entry.assertions[0].id);
    expect(new Set(ids).size).toBe(2);
    expect(result.cases[0].updatedAt).toBe("2026-07-31T00:00:00.000Z");
  });

  it("skips a case that already asserts exactly this and says why", () => {
    const existing = testCase("a", [{ ...budget, id: "existing" }]);
    const result = applyBulkAssertionEdit([existing, testCase("b")], {
      kind: "add",
      assertion: budget,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changedCases).toBe(1);
    expect(result.outcomes[0]).toMatchObject({
      changed: false,
      reason: "Already asserts exactly this.",
    });
    expect(result.cases[0]).toBe(existing);
  });

  it("optionally skips a case that already has the kind with a different budget", () => {
    const existing = testCase("a", [
      { ...budget, id: "existing", config: { maxMs: 500 } },
    ]);
    const result = applyBulkAssertionEdit([existing], {
      kind: "add",
      assertion: budget,
      skipWhenKindPresent: true,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changedCases).toBe(0);
  });

  it("removes, disables, and rewrites by kind", () => {
    const cases = [testCase("a", [{ ...budget, id: "x" }])];
    const removed = applyBulkAssertionEdit(cases, {
      kind: "remove-kind",
      assertionKind: "response-time-under",
    });
    const disabled = applyBulkAssertionEdit(cases, {
      kind: "set-enabled",
      assertionKind: "response-time-under",
      enabled: false,
    });
    const rewritten = applyBulkAssertionEdit(cases, {
      kind: "replace-config",
      assertionKind: "response-time-under",
      config: { maxMs: 5_000 },
    });
    expect(removed.ok && removed.cases[0].assertions).toHaveLength(0);
    expect(disabled.ok && disabled.cases[0].assertions[0].enabled).toBe(false);
    expect(rewritten.ok && rewritten.cases[0].assertions[0]).toMatchObject({
      config: { maxMs: 5_000 },
    });
  });

  it("rejects an invalid edit before touching any case", () => {
    const result = applyBulkAssertionEdit([testCase("a")], {
      kind: "replace-config",
      assertionKind: "response-time-under",
      config: { maxMs: -1 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("describes an edit for a confirmation prompt", () => {
    expect(describeBulkEdit({ kind: "add", assertion: budget })).toBe(
      "Add “Responds under 2000ms”"
    );
    expect(
      describeBulkEdit({ kind: "remove-kind", assertionKind: "status-equals" })
    ).toBe("Remove every status-equals assertion");
  });
});
