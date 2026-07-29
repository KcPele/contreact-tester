import { describe, expect, test } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { generateComprehensiveCases } from "./comprehensive-cases";
import { normalizeRequestMutationPlan } from "./request-mutation-normalization";

const endpoint: EndpointConfig = {
  id: "create-user",
  backendId: "backend-one",
  name: "Create user",
  method: "POST",
  url: "/users/{id}",
  body: JSON.stringify({ name: "Ada", age: 40, tags: ["founder"] }),
  pathParams: { id: "user-1" },
  queryParams: [{ name: "notify", value: "true", required: false, enabled: true }],
  parameterDefinitions: [
    { name: "id", location: "path", required: true, schema: { type: "string", format: "uuid" } },
    { name: "notify", location: "query", required: false, schema: { type: "boolean" } },
  ],
  requestContentType: "application/json",
  requestBodyDefinition: {
    required: true,
    contentType: "application/json",
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "age"],
      properties: {
        name: { type: "string", minLength: 2, maxLength: 20 },
        age: { type: "integer", minimum: 18, maximum: 120 },
        tags: { type: "array", maxItems: 3, uniqueItems: true, items: { type: "string" } },
      },
    },
  },
  responseDefinitions: [
    {
      status: "201",
      description: "Created",
      contentType: "application/json",
      schema: {
        type: "object",
        required: ["id", "createdAt"],
        properties: {
          id: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
        },
      },
    },
    {
      status: "422",
      description: "Validation error",
      contentType: "application/json",
      schema: {
        type: "object",
        required: ["message"],
        properties: { message: { type: "string" } },
      },
    },
  ],
};

describe("generateComprehensiveCases", () => {
  test("composes deterministic baseline, precise omissions, and seeded boundary cases", () => {
    const first = generateComprehensiveCases(endpoint, {
      seed: "release-42",
      hasAuthentication: true,
      maxCases: 120,
      responseTimeLimitMs: 1_500,
      payloadSizeLimitBytes: 64_000,
    });
    const replay = generateComprehensiveCases(endpoint, {
      seed: "release-42",
      hasAuthentication: true,
      maxCases: 120,
      responseTimeLimitMs: 1_500,
      payloadSizeLimitBytes: 64_000,
    });

    expect(replay).toEqual(first);
    expect(first.seed).toBe("release-42");
    expect(first.cases.length).toBeGreaterThan(20);
    expect(new Set(first.cases.map(({ id }) => id)).size).toBe(first.cases.length);
    expect(first.cases).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Happy path" }),
      expect.objectContaining({ name: "Missing authentication", requestVariant: "without-auth" }),
      expect.objectContaining({
        name: "Missing required path: id",
        requestMutationPlan: expect.objectContaining({
          mutations: [expect.objectContaining({ kind: "remove", target: { location: "path", name: "id" } })],
        }),
      }),
      expect.objectContaining({
        name: "Missing required body field: name",
        requestMutationPlan: expect.objectContaining({
          mutations: [expect.objectContaining({ kind: "remove", target: { location: "body", path: ["name"] } })],
        }),
      }),
    ]));
    expect(first.cases.some((item) =>
      item.requestMutationPlan?.mutations.some((mutation) => mutation.kind === "set")
    )).toBe(true);
    expect(first.cases.filter((item) => item.requestMutationPlan).every((item) =>
      normalizeRequestMutationPlan(item.requestMutationPlan).ok
    )).toBe(true);
    expect(first.cases.some((item) =>
      item.assertions.some((assertion) => assertion.kind === "body-schema")
    )).toBe(true);
    expect(first.cases.some((item) =>
      item.assertions.some((assertion) => assertion.kind === "payload-size")
    )).toBe(true);
    expect(JSON.stringify(first)).not.toContain("Bearer");
  });

  test("is highly customizable and reports hard ceilings instead of over-generating", () => {
    const result = generateComprehensiveCases(endpoint, {
      seed: 9,
      maxCases: 5,
      categories: {
        baseline: false,
        authentication: false,
        "required-inputs": false,
        "valid-boundaries": false,
        "invalid-boundaries": true,
      },
      valueCategories: {
        representative: false,
        "enum-const": false,
        "string-edge": true,
        format: false,
        "numeric-boundary": false,
        "boolean-null": false,
        "type-mutation": false,
        "array-boundary": false,
        "object-boundary": false,
        composition: false,
      },
    });

    expect(result.cases).toHaveLength(5);
    expect(result.cases.every((item) => item.enabled === false)).toBe(true);
    expect(result.cases.every((item) => item.name !== "Happy path")).toBe(true);
    expect(result.truncated).toBe(true);
    expect(result.skipped).toEqual(expect.arrayContaining([
      expect.objectContaining({ reason: expect.stringContaining("5-case limit") }),
    ]));
  });

  test("rejects unsafe customization with a visible skip and safe defaults", () => {
    const result = generateComprehensiveCases(endpoint, {
      negativeStatusCodes: [99, 422, 700, 422],
      maxCases: 50_000,
      responseTimeLimitMs: -1,
      payloadSizeLimitBytes: Number.POSITIVE_INFINITY,
    });

    expect(result.cases.length).toBeLessThanOrEqual(250);
    expect(result.cases.every(({ assertions }) => assertions.every((assertion) => {
      if (assertion.kind !== "status-in" || !("config" in assertion)) return true;
      return assertion.config.statuses.every((status) => status >= 100 && status <= 599);
    }))).toBe(true);
    expect(result.skipped).toEqual(expect.arrayContaining([
      expect.objectContaining({ reason: expect.stringContaining("maximum case count") }),
      expect.objectContaining({ reason: expect.stringContaining("response-time") }),
      expect.objectContaining({ reason: expect.stringContaining("payload-size") }),
    ]));
  });
});
