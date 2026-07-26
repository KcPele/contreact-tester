import { describe, expect, test } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { generateEndpointBoundaryValues } from "./generate-endpoint-values";

function body(schema: unknown): EndpointConfig {
  return {
    id: "composite",
    name: "Composite body",
    method: "POST",
    url: "/composite",
    body: "",
    requestBodyDefinition: { required: true, schema },
  };
}

describe("composite boundary generation", () => {
  test("covers array sizes, item values, duplicates, and uniqueness", () => {
    const result = generateEndpointBoundaryValues(body({
      type: "array",
      minItems: 1,
      maxItems: 3,
      uniqueItems: true,
      items: { type: "string", minLength: 1 },
    }), { seed: "arrays" });

    expect(result.values).toEqual(expect.arrayContaining([
      expect.objectContaining({ category: "array-boundary", variant: "empty", value: [], expectedValidity: "invalid" }),
      expect.objectContaining({ category: "array-boundary", variant: "min-items", value: expect.any(Array), expectedValidity: "valid" }),
      expect.objectContaining({ category: "array-boundary", variant: "max-items", value: expect.any(Array), expectedValidity: "valid" }),
      expect.objectContaining({ category: "array-boundary", variant: "above-max-items", expectedValidity: "invalid" }),
      expect.objectContaining({ category: "array-boundary", variant: "duplicates", expectedValidity: "invalid" }),
      expect.objectContaining({ category: "array-boundary", variant: "unique-items", expectedValidity: "valid" }),
    ]));
    expect(result.values.some((item) => item.provenance.schemaPath === "$.items")).toBe(true);
  });

  test("covers required, optional, additional, and property-count mutations", () => {
    const result = generateEndpointBoundaryValues(body({
      type: "object",
      required: ["name"],
      minProperties: 1,
      maxProperties: 2,
      additionalProperties: false,
      properties: {
        name: { type: "string", minLength: 1 },
        note: { type: "string" },
      },
    }), { seed: "objects" });

    expect(result.values).toEqual(expect.arrayContaining([
      expect.objectContaining({ category: "object-boundary", variant: "required-only", value: expect.objectContaining({ name: expect.any(String) }), expectedValidity: "valid" }),
      expect.objectContaining({ category: "object-boundary", variant: "with-optional", value: expect.objectContaining({ name: expect.any(String), note: expect.any(String) }), expectedValidity: "valid" }),
      expect.objectContaining({ category: "object-boundary", variant: "omit-required-name", expectedValidity: "invalid" }),
      expect.objectContaining({ category: "object-boundary", variant: "additional-property", expectedValidity: "invalid" }),
      expect.objectContaining({ category: "object-boundary", variant: "min-properties", expectedValidity: "valid" }),
      expect.objectContaining({ category: "object-boundary", variant: "max-properties", expectedValidity: "valid" }),
    ]));
  });

  test("covers booleans, nullability, and wrong-type mutations", () => {
    const endpoint: EndpointConfig = {
      ...body({ type: "boolean" }),
      parameterDefinitions: [
        { name: "optional", location: "query", required: false, schema: { type: "string", nullable: true } },
        { name: "required", location: "query", required: false, schema: { type: "integer" } },
      ],
    };
    const result = generateEndpointBoundaryValues(endpoint);
    expect(result.values).toEqual(expect.arrayContaining([
      expect.objectContaining({ category: "boolean-null", variant: "true", value: true, expectedValidity: "valid" }),
      expect.objectContaining({ category: "boolean-null", variant: "false", value: false, expectedValidity: "valid" }),
      expect.objectContaining({ category: "boolean-null", variant: "nullable", provenance: expect.objectContaining({ name: "optional" }), value: null, expectedValidity: "valid" }),
      expect.objectContaining({ category: "boolean-null", variant: "non-nullable", provenance: expect.objectContaining({ name: "required" }), value: null, expectedValidity: "invalid" }),
      expect.objectContaining({ category: "type-mutation", variant: "wrong-type", expectedValidity: "invalid" }),
    ]));
  });
});
