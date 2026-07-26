import { describe, expect, test } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { generateEndpointBoundaryValues } from "./generate-endpoint-values";

function endpoint(): EndpointConfig {
  return {
    id: "users",
    name: "Create user",
    method: "POST",
    url: "/users/{id}",
    body: "",
    parameterDefinitions: [{
      name: "id",
      location: "path",
      required: true,
      schema: { type: "string", minLength: 2, maxLength: 8 },
      example: "user-42",
    }],
    requestBodyDefinition: {
      required: true,
      schema: {
        type: "object",
        required: ["age"],
        properties: { age: { type: "integer", minimum: 1, maximum: 120 } },
      },
    },
  };
}

describe("generateEndpointBoundaryValues", () => {
  test("is seed-replayable with stable keys and endpoint provenance", () => {
    const first = generateEndpointBoundaryValues(endpoint(), { seed: "replay-42" });
    const replay = generateEndpointBoundaryValues(endpoint(), { seed: "replay-42" });
    const anotherSeed = generateEndpointBoundaryValues(endpoint(), { seed: "replay-43" });
    const anotherEndpoint = generateEndpointBoundaryValues({ ...endpoint(), id: "other-users" }, { seed: "replay-42" });

    expect(first).toEqual(replay);
    expect(first.values.length).toBeGreaterThan(0);
    expect(new Set(first.values.map((item) => item.stableKey)).size).toBe(first.values.length);
    expect(first.values).toEqual(expect.arrayContaining([
      expect.objectContaining({
        provenance: expect.objectContaining({ source: "parameter", name: "id", location: "path" }),
      }),
      expect.objectContaining({
        provenance: expect.objectContaining({ source: "request-body" }),
      }),
      expect.objectContaining({
        category: "representative",
        variant: "example",
        value: "user-42",
      }),
    ]));
    expect(first.values.map((item) => item.stableKey)).toEqual(
      anotherSeed.values.map((item) => item.stableKey)
    );
    expect(first.values.map((item) => item.value)).not.toEqual(
      anotherSeed.values.map((item) => item.value)
    );
    expect(first.values.map((item) => item.stableKey)).not.toEqual(
      anotherEndpoint.values.map((item) => item.stableKey)
    );
  });
});
