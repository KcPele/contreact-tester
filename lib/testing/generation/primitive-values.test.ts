import { describe, expect, test } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { generateEndpointBoundaryValues } from "./generate-endpoint-values";

function parameters(schemas: unknown[]): EndpointConfig {
  return {
    id: "primitive",
    name: "Primitive values",
    method: "GET",
    url: "/values",
    body: "",
    parameterDefinitions: schemas.map((schema, index) => ({
      name: `value${index}`,
      location: "query",
      required: false,
      schema,
    })),
  };
}

function variants(result: ReturnType<typeof generateEndpointBoundaryValues>, name: string) {
  return result.values.filter((item) => item.provenance.name === name);
}

describe("primitive boundary generation", () => {
  test("covers string edges, enum/const, length bounds, and safe patterns", () => {
    const result = generateEndpointBoundaryValues(parameters([
      { type: "string", minLength: 2, maxLength: 4 },
      { type: "string", enum: ["red", "blue"] },
      { type: "string", const: "fixed" },
      { type: "string", pattern: "^[A-Z]{2,4}$" },
    ]), { seed: "strings" });

    expect(variants(result, "value0")).toEqual(expect.arrayContaining([
      expect.objectContaining({ variant: "min-length", value: expect.stringMatching(/^.{2}$/u), expectedValidity: "valid" }),
      expect.objectContaining({ variant: "below-min-length", value: expect.stringMatching(/^.{1}$/u), expectedValidity: "invalid" }),
      expect.objectContaining({ variant: "max-length", value: expect.stringMatching(/^.{4}$/u), expectedValidity: "valid" }),
      expect.objectContaining({ variant: "above-max-length", expectedValidity: "invalid" }),
      expect.objectContaining({ variant: "empty", value: "", expectedValidity: "invalid" }),
      expect.objectContaining({ variant: "unicode" }),
      expect.objectContaining({ variant: "emoji" }),
      expect.objectContaining({ variant: "control" }),
    ]));
    expect(variants(result, "value1")).toEqual(expect.arrayContaining([
      expect.objectContaining({ variant: "enum-0", value: "red", expectedValidity: "valid" }),
      expect.objectContaining({ variant: "outside-enum", expectedValidity: "invalid" }),
    ]));
    expect(variants(result, "value2")).toEqual(expect.arrayContaining([
      expect.objectContaining({ variant: "const", value: "fixed", expectedValidity: "valid" }),
      expect.objectContaining({ variant: "not-const", expectedValidity: "invalid" }),
    ]));
    expect(variants(result, "value3")).toEqual(expect.arrayContaining([
      expect.objectContaining({ variant: "pattern-match", value: "AA", expectedValidity: "valid" }),
      expect.objectContaining({ variant: "pattern-mismatch", expectedValidity: "invalid" }),
    ]));
  });

  test("generates only safely supported formats and explains unsafe patterns", () => {
    const formats = ["uuid", "date", "date-time", "email", "uri", "ipv4", "ipv6"];
    const result = generateEndpointBoundaryValues(parameters([
      ...formats.map((format) => ({ type: "string", format })),
      { type: "string", format: "hostname" },
      { type: "string", pattern: "^(a+)+$" },
      { type: "string", pattern: "^[a]{100000000}$" },
      { type: "string", format: "email", pattern: "^[0-9]{2}$" },
    ]));
    for (let index = 0; index < formats.length; index += 1) {
      expect(variants(result, `value${index}`)).toEqual(expect.arrayContaining([
        expect.objectContaining({ category: "format", variant: "format-valid", expectedValidity: "valid" }),
        expect.objectContaining({ category: "format", variant: "format-invalid", expectedValidity: "invalid" }),
      ]));
    }
    const validFormat = (index: number) => variants(result, `value${index}`)
      .find((item) => item.variant === "format-valid")?.value;
    expect(validFormat(0)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(Number.isNaN(Date.parse(String(validFormat(1))))).toBe(false);
    expect(Number.isNaN(Date.parse(String(validFormat(2))))).toBe(false);
    expect(String(validFormat(3))).toContain("@example.test");
    expect(() => new URL(String(validFormat(4)))).not.toThrow();
    expect(String(validFormat(5)).split(".").map(Number).every((part) => part >= 0 && part <= 255)).toBe(true);
    expect(String(validFormat(6))).toContain("2001:db8::");
    expect(result.skips).toEqual(expect.arrayContaining([
      expect.objectContaining({ reasonCode: "unsupported-format", provenance: expect.objectContaining({ name: "value7" }) }),
      expect.objectContaining({ reasonCode: "unsafe-pattern", provenance: expect.objectContaining({ name: "value8" }) }),
      expect.objectContaining({ reasonCode: "unsafe-pattern", provenance: expect.objectContaining({ name: "value9" }) }),
      expect.objectContaining({ reasonCode: "unsupported-format-pattern-intersection", provenance: expect.objectContaining({ name: "value10" }) }),
    ]));
  });

  test("covers numeric bounds, exclusivity, multipleOf, zero, negative, and skips non-finite constraints", () => {
    const result = generateEndpointBoundaryValues(parameters([
      { type: "integer", minimum: 1, maximum: 5, multipleOf: 2 },
      { type: "number", exclusiveMinimum: 0, exclusiveMaximum: 10 },
      { type: "number", minimum: Number.NEGATIVE_INFINITY },
      { type: "number", minimum: Number.MAX_VALUE },
      { type: "integer", minimum: 1.2, maximum: 5 },
      { type: "integer", multipleOf: 0.5 },
    ]));
    expect(variants(result, "value0")).toEqual(expect.arrayContaining([
      expect.objectContaining({ variant: "minimum", value: 1, expectedValidity: "invalid" }),
      expect.objectContaining({ variant: "maximum", value: 5, expectedValidity: "invalid" }),
      expect.objectContaining({ variant: "multiple", value: 2, expectedValidity: "valid" }),
      expect.objectContaining({ variant: "not-multiple", expectedValidity: "invalid" }),
      expect.objectContaining({ variant: "zero", expectedValidity: "invalid" }),
      expect.objectContaining({ variant: "negative", expectedValidity: "invalid" }),
    ]));
    expect(variants(result, "value1")).toEqual(expect.arrayContaining([
      expect.objectContaining({ variant: "exclusive-minimum", value: 0, expectedValidity: "invalid" }),
      expect.objectContaining({ variant: "above-exclusive-minimum", expectedValidity: "valid" }),
      expect.objectContaining({ variant: "exclusive-maximum", value: 10, expectedValidity: "invalid" }),
    ]));
    expect(result.skips).toEqual(expect.arrayContaining([
      expect.objectContaining({ reasonCode: "non-finite-constraint", provenance: expect.objectContaining({ name: "value2" }) }),
      expect.objectContaining({ reasonCode: "non-finite-value" }),
    ]));
    expect(variants(result, "value3").every((item) =>
      typeof item.value !== "number" || Number.isFinite(item.value)
    )).toBe(true);
    expect(variants(result, "value4").filter((item) => item.value === 1)).toEqual(
      expect.arrayContaining([expect.objectContaining({ expectedValidity: "invalid" })])
    );
    expect(variants(result, "value4").some((item) =>
      item.value === 1 && item.expectedValidity === "valid"
    )).toBe(false);
    expect(variants(result, "value5").some((item) =>
      item.variant === "not-multiple" && item.expectedValidity === "invalid"
    )).toBe(false);
    expect(result.skips).toEqual(expect.arrayContaining([
      expect.objectContaining({ reasonCode: "unrepresentable-not-multiple", provenance: expect.objectContaining({ name: "value5" }) }),
    ]));
  });

  test("supports category opt-out without changing remaining stable keys", () => {
    const source = parameters([{ type: "string", minLength: 1 }]);
    const all = generateEndpointBoundaryValues(source, { seed: "same" });
    const limited = generateEndpointBoundaryValues(source, {
      seed: "same",
      categories: { "string-edge": false },
    });
    expect(limited.values.some((item) => item.category === "string-edge")).toBe(false);
    expect(limited.values.map((item) => item.stableKey)).toEqual(
      all.values.filter((item) => item.category !== "string-edge").map((item) => item.stableKey)
    );
  });
});
