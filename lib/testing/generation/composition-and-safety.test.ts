import { describe, expect, test } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { generateEndpointBoundaryValues } from "./generate-endpoint-values";

function parameters(schemas: unknown[]): EndpointConfig {
  return {
    id: "safety",
    name: "Safety",
    method: "GET",
    url: "/safety",
    body: "",
    parameterDefinitions: schemas.map((schema, index) => ({
      name: `schema${index}`,
      location: "query",
      required: false,
      schema,
    })),
  };
}

describe("composition generation", () => {
  test("handles coherent oneOf, anyOf, and allOf without cartesian expansion", () => {
    const result = generateEndpointBoundaryValues(parameters([
      { oneOf: [{ const: "email" }, { type: "integer", minimum: 1 }] },
      { anyOf: [{ type: "boolean" }, { type: "string", minLength: 1 }] },
      {
        allOf: [
          { type: "object", required: ["id"], properties: { id: { type: "integer" } } },
          { type: "object", required: ["name"], properties: { name: { type: "string" } } },
        ],
      },
    ]), { limits: { maxChoices: 4 } });

    expect(result.values).toEqual(expect.arrayContaining([
      expect.objectContaining({ category: "composition", variant: "oneOf-0", value: "email", expectedValidity: "valid" }),
      expect.objectContaining({ category: "composition", variant: "oneOf-1", expectedValidity: "valid" }),
      expect.objectContaining({ category: "composition", variant: "anyOf-0", expectedValidity: "valid" }),
      expect.objectContaining({ category: "composition", variant: "anyOf-1", expectedValidity: "valid" }),
      expect.objectContaining({ category: "composition", variant: "allOf", value: expect.objectContaining({ id: expect.any(Number), name: expect.any(String) }), expectedValidity: "valid" }),
    ]));
    expect(result.values.filter((item) => item.category === "composition").length).toBeLessThanOrEqual(5);
  });

  test("skips ambiguous oneOf and impossible allOf intersections", () => {
    const result = generateEndpointBoundaryValues(parameters([
      { oneOf: [{ type: "string" }, { type: "string", minLength: 2 }] },
      { allOf: [{ type: "string" }, { type: "integer" }] },
      { oneOf: [{ type: "integer" }, { type: "number" }] },
      { minimum: 10, anyOf: [{ type: "integer", maximum: 5 }] },
      { allOf: [{ type: "integer", multipleOf: 2 }, { type: "integer", multipleOf: 3 }] },
    ]));
    expect(result.skips).toEqual(expect.arrayContaining([
      expect.objectContaining({ reasonCode: "ambiguous-one-of", provenance: expect.objectContaining({ name: "schema0" }) }),
      expect.objectContaining({ reasonCode: "impossible-all-of", provenance: expect.objectContaining({ name: "schema1" }) }),
      expect.objectContaining({ reasonCode: "ambiguous-one-of", provenance: expect.objectContaining({ name: "schema2" }) }),
      expect.objectContaining({ reasonCode: "unsupported-composition-siblings", provenance: expect.objectContaining({ name: "schema3" }) }),
    ]));
    expect(result.values).toEqual(expect.arrayContaining([
      expect.objectContaining({ variant: "multiple", value: 6, expectedValidity: "valid" }),
    ]));
  });
});

describe("malformed and bounded schemas", () => {
  test("reports impossible and malformed schemas without fabricated valid values", () => {
    const result = generateEndpointBoundaryValues(parameters([
      { type: "string", minLength: 5, maxLength: 2 },
      { type: "number", minimum: 10, maximum: 2 },
      { type: "array", minItems: 3, maxItems: 1, items: { type: "string" } },
      { type: "object", required: ["missing"], properties: {}, additionalProperties: false },
      { type: "integer", multipleOf: 0 },
      { type: "number", minimum: 1, maximum: 1, exclusiveMinimum: true },
      { type: "integer", minimum: 0.2, maximum: 0.8 },
      { type: "number", minimum: 1, maximum: 1, multipleOf: 2 },
      { type: "object", minProperties: 2, properties: { only: { type: "string" } }, additionalProperties: false },
      { type: "mystery" },
      "not-a-schema",
      { type: "string", minLength: "5" },
      { type: "object", required: ["x"], properties: { x: {} } },
    ]));
    expect(result.skips.map((item) => item.reasonCode)).toEqual(expect.arrayContaining([
      "impossible-string-bounds",
      "impossible-numeric-bounds",
      "impossible-array-bounds",
      "impossible-required-property",
      "impossible-multiple-of",
      "impossible-integer-bounds",
      "impossible-object-bounds",
      "unknown-type",
      "malformed-schema",
      "malformed-keyword",
      "unserializable-value",
    ]));
    for (let index = 0; index < 5; index += 1) {
      expect(result.values.some((item) => item.provenance.name === `schema${index}` && item.expectedValidity === "valid")).toBe(false);
    }
  });

  test("keeps valid documented values and rejects contradictory examples, enum members, and const", () => {
    const result = generateEndpointBoundaryValues(parameters([
      { type: "integer", enum: [1, "wrong"] },
      { type: "integer", example: "wrong", default: 3 },
      { type: "string", minLength: 5, const: "x" },
    ]));
    expect(result.values).toEqual(expect.arrayContaining([
      expect.objectContaining({ variant: "enum-0", value: 1, expectedValidity: "valid" }),
      expect.objectContaining({ category: "representative", variant: "default", value: 3, expectedValidity: "valid" }),
    ]));
    expect(result.skips).toEqual(expect.arrayContaining([
      expect.objectContaining({ reasonCode: "malformed-enum-member" }),
      expect.objectContaining({ reasonCode: "malformed-example" }),
      expect.objectContaining({ reasonCode: "impossible-const" }),
    ]));
  });

  test("terminates cycles, rejects prototype keys, and never executes hostile regex", () => {
    const cyclic: Record<string, unknown> = { type: "object", properties: {} };
    (cyclic.properties as Record<string, unknown>).self = cyclic;
    const unsafe = JSON.parse('{"type":"object","properties":{"__proto__":{"type":"string"},"safe":{"type":"string"}}}');
    const result = generateEndpointBoundaryValues(parameters([
      cyclic,
      unsafe,
      { type: "string", pattern: "^(a+)+$" },
      { type: "string", pattern: "a".repeat(10_000) },
    ]));
    expect(result.skips).toEqual(expect.arrayContaining([
      expect.objectContaining({ reasonCode: "cyclic-schema" }),
      expect.objectContaining({ reasonCode: "unsafe-property" }),
      expect.objectContaining({ reasonCode: "unsafe-pattern" }),
    ]));
    expect(JSON.stringify(result.values)).not.toContain("__proto__");
  });

  test("turns hostile schema access into a bounded skip instead of throwing", () => {
    const hostile = new Proxy({}, {
      get: () => { throw new Error("do not expose this"); },
    });
    const result = generateEndpointBoundaryValues(parameters([hostile]));
    expect(result).toMatchObject({
      values: [],
      skips: [expect.objectContaining({
        reasonCode: "schema-processing-error",
        reason: "Malformed schema access was rejected safely.",
      })],
    });
    expect(JSON.stringify(result)).not.toContain("do not expose this");
  });

  test("detaches documented JSON and rejects unsafe prototype keys", () => {
    const example = { value: "before" };
    const unsafe = JSON.parse('{"constructor":{"polluted":true}}');
    const result = generateEndpointBoundaryValues(parameters([
      { type: "object", properties: { value: { type: "string" } }, example },
      { type: "object", example: unsafe },
    ]));
    example.value = "after";
    expect(result.values).toEqual(expect.arrayContaining([
      expect.objectContaining({ variant: "example", value: { value: "before" } }),
    ]));
    expect(JSON.stringify(result.values)).not.toContain("after");
    expect(result.skips).toEqual(expect.arrayContaining([
      expect.objectContaining({ reasonCode: "unsafe-property", provenance: expect.objectContaining({ name: "schema1" }) }),
    ]));
  });

  test("enforces depth, node, value, text, array, property, choice, and byte limits", () => {
    let deep: unknown = { type: "string" };
    for (let index = 0; index < 12; index += 1) {
      deep = { type: "object", required: ["child"], properties: { child: deep } };
    }
    const result = generateEndpointBoundaryValues(parameters([
      deep,
      { type: "string", minLength: 50 },
      { type: "array", minItems: 5, items: { type: "string" } },
      { type: "object", minProperties: 5, additionalProperties: true },
      { enum: ["a", "b", "c", "d"] },
    ]), {
      seed: "limits",
      limits: {
        maxDepth: 2,
        maxNodes: 8,
        maxValues: 12,
        maxTextLength: 8,
        maxSerializedBytes: 220,
        maxArrayItems: 2,
        maxObjectProperties: 4,
        maxChoices: 2,
      },
    });
    expect(result.values.length).toBeLessThanOrEqual(12);
    expect(result.serializedBytes).toBeLessThanOrEqual(220);
    expect(result.visitedNodes).toBeLessThanOrEqual(9);
    expect(result.skips.map((item) => item.reasonCode)).toEqual(expect.arrayContaining([
      "max-depth",
      "max-text-length",
      "max-array-items",
      "max-object-properties",
      "max-choices",
    ]));
  });
});
