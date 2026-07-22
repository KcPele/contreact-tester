import { describe, expect, test } from "vitest";
import type { ApiAssertion, TestResponseRecord } from "./types";
import { evaluateAssertion, evaluateAssertions } from "./assertions";

const response: TestResponseRecord = {
  status: 201,
  headers: { "Content-Type": "application/json", "x-request-id": "req-1" },
  body: {
    data: {
      items: [{ id: 7, active: true }],
      nullable: null,
    },
  },
  durationMs: 125,
};

function assertion(
  kind: ApiAssertion["kind"],
  overrides: Partial<ApiAssertion> = {}
): ApiAssertion {
  return {
    id: `assertion-${kind}`,
    kind,
    label: kind,
    enabled: true,
    ...overrides,
  };
}

describe("evaluateAssertion", () => {
  test.each([
    [assertion("status-equals", { expected: 201 }), true],
    [assertion("status-equals", { expected: "201" }), false],
    [assertion("status-in", { expected: [200, 201, 204] }), true],
    [assertion("status-in", { expected: ["201"] }), false],
    [assertion("response-time-under", { expected: 126 }), true],
    [assertion("response-time-under", { expected: 125 }), false],
  ])("evaluates %s without coercing expected values", (input, passed) => {
    expect(evaluateAssertion(input, response).passed).toBe(passed);
  });

  test("matches header names case-insensitively and reports missing headers", () => {
    expect(
      evaluateAssertion(
        assertion("header-exists", { path: "content-type" }),
        response
      ).passed
    ).toBe(true);
    expect(
      evaluateAssertion(
        assertion("header-exists", { path: "x-missing" }),
        response
      ).passed
    ).toBe(false);

    const equal = evaluateAssertion(
      assertion("header-equals", {
        path: "X-Request-ID",
        expected: "req-1",
      }),
      response
    );
    expect(equal).toMatchObject({ passed: true, actual: "req-1" });

    const missing = evaluateAssertion(
      assertion("header-equals", { path: "x-missing", expected: "value" }),
      response
    );
    expect(missing).toMatchObject({ passed: false, actual: undefined });
    expect(missing.message).toContain("not present");
  });

  test("resolves owned body paths including array indices", () => {
    expect(
      evaluateAssertion(
        assertion("body-path-exists", { path: "data.items[0].id" }),
        response
      ).passed
    ).toBe(true);
    expect(
      evaluateAssertion(
        assertion("body-path-equals", {
          path: "data.items[0]",
          expected: { id: 7, active: true },
        }),
        response
      ).passed
    ).toBe(true);
    expect(
      evaluateAssertion(
        assertion("body-path-equals", {
          path: "data.items[0].id",
          expected: "7",
        }),
        response
      ).passed
    ).toBe(false);
    expect(
      evaluateAssertion(
        assertion("body-path-exists", { path: "data.items[2].id" }),
        response
      )
    ).toMatchObject({ passed: false, actual: undefined });
  });

  test("does not traverse prototype properties", () => {
    const result = evaluateAssertion(
      assertion("body-path-exists", { path: "data.constructor.name" }),
      response
    );
    expect(result.passed).toBe(false);
    expect(result.message).toContain("could not be resolved safely");
  });

  test.each([
    ["data.items", "array", true],
    ["data.items[0].id", "integer", true],
    ["data.items[0].id", "number", true],
    ["data.nullable", "null", true],
    ["data.items", "object", false],
  ])("checks body type %s as %s", (path, expected, passed) => {
    expect(
      evaluateAssertion(
        assertion("body-path-type", { path, expected }),
        response
      ).passed
    ).toBe(passed);
  });

  test("validates a response body against an OpenAPI-style JSON schema", () => {
    const schema = {
      type: "object",
      required: ["data"],
      properties: {
        data: {
          type: "object",
          required: ["items"],
          properties: {
            items: {
              type: "array",
              minItems: 1,
              items: {
                type: "object",
                required: ["id", "active"],
                properties: {
                  id: { type: "integer", minimum: 1 },
                  active: { const: true },
                },
              },
            },
          },
        },
      },
    };

    expect(
      evaluateAssertion(assertion("body-schema", { expected: schema }), response)
        .passed
    ).toBe(true);

    const failed = evaluateAssertion(
      assertion("body-schema", {
        expected: {
          type: "object",
          required: ["missing"],
          properties: { missing: { type: "string" } },
        },
      }),
      response
    );
    expect(failed.passed).toBe(false);
    expect(failed.message).toContain("$.missing");
  });

  test("supports local JSON Schema references and standard formats", () => {
    const withReference = {
      $defs: {
        response: {
          type: "object",
          required: ["data"],
          properties: { data: { type: "object" } },
        },
      },
      $ref: "#/$defs/response",
    };
    expect(
      evaluateAssertion(
        assertion("body-schema", { expected: withReference }),
        response
      ).passed
    ).toBe(true);

    expect(
      evaluateAssertion(
        assertion("body-schema", {
          expected: { type: "string", format: "email" },
        }),
        { ...response, body: "not-an-email" }
      ).passed
    ).toBe(false);
  });

  test("returns configuration failures instead of throwing", () => {
    expect(() =>
      evaluateAssertion(assertion("status-in", { expected: "201" }), response)
    ).not.toThrow();
    const invalidSchema = evaluateAssertion(
      assertion("body-schema", { expected: null }),
      response
    );
    expect(invalidSchema).toMatchObject({ passed: false });
    expect(invalidSchema.message).toContain("Assertion could not be evaluated");
  });
});

describe("evaluateAssertions", () => {
  test("omits disabled assertions and preserves declaration order", () => {
    const results = evaluateAssertions(
      [
        assertion("status-equals", { id: "first", expected: 201 }),
        assertion("status-equals", {
          id: "disabled",
          enabled: false,
          expected: 500,
        }),
        assertion("header-exists", { id: "last", path: "x-request-id" }),
      ],
      response
    );
    expect(results.map((result) => result.assertionId)).toEqual(["first", "last"]);
  });
});
