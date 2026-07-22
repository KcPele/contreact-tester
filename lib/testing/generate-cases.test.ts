import { describe, expect, test } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { generateRecommendedCases } from "./generate-cases";

const importedEndpoint: EndpointConfig = {
  id: "endpoint-users",
  backendId: "backend-one",
  name: "Get user",
  method: "GET",
  url: "/users/{id}",
  body: "",
  pathParams: { id: "42" },
  queryParams: [
    { name: "include", value: "profile", required: true, enabled: true },
  ],
  headers: { authorization: "Bearer {{token}}" },
  responseDefinitions: [
    {
      status: "200",
      description: "Found",
      contentType: "application/json",
      example: JSON.stringify({ user: { id: "42", active: true } }),
    },
    { status: "404", description: "Missing" },
    { status: "default", description: "Unexpected" },
  ],
  importMeta: {
    sourceId: "spec-one",
    sourceTitle: "Users API",
    sourceHash: "source-hash",
    operationKey: "GET /users/{id}",
    baselineHash: "baseline-hash",
    importedAt: new Date(0).toISOString(),
  },
};

describe("generateRecommendedCases", () => {
  test("is deterministic and covers every representable recommendation", () => {
    const first = generateRecommendedCases(importedEndpoint, {
      hasAuthentication: true,
    });
    const second = generateRecommendedCases(importedEndpoint, {
      hasAuthentication: true,
    });

    expect(second).toEqual(first);
    expect(first.cases.map((testCase) => testCase.id)).toEqual([
      "generated-428bdfa7",
      "generated-4d0823cc",
      "generated-431507ca",
      "generated-2e9af414",
      "generated-85772b52",
      "generated-9ceacf18",
      "generated-07b5856b",
    ]);
    expect(first.cases.map((testCase) => testCase.name)).toEqual([
      "Happy path",
      "Response time under 2000 ms",
      "Documented 200 response",
      "Documented 404 response",
      "Response body example",
      "Missing authentication",
      "Missing required input",
    ]);
    expect(first.cases.every((testCase) => testCase.source === "generated")).toBe(true);
    expect(first.cases.every((testCase) => testCase.endpointId === importedEndpoint.id)).toBe(true);
    expect(first.cases.find((testCase) => testCase.name === "Documented 404 response"))
      .toMatchObject({ requestVariant: "missing-required" });
    expect(first.cases.find((testCase) => testCase.name === "Response body example")?.assertions)
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: "body-path-type", path: "user.id", expected: "string" }),
        expect.objectContaining({ kind: "body-path-type", path: "user.active", expected: "boolean" }),
      ]));
    expect(JSON.stringify(first.cases)).not.toContain("Bearer {{token}}");
    expect(first.skipped).toEqual([]);
  });

  test("uses any 2xx for an undocumented happy path and explains unsupported cases", () => {
    const result = generateRecommendedCases({
      id: "endpoint-health",
      name: "Health",
      method: "GET",
      url: "/health",
      body: "",
    });

    expect(result.cases).toHaveLength(2);
    expect(result.cases[0].assertions[0]).toMatchObject({
      kind: "status-in",
      expected: expect.arrayContaining([200, 299]),
    });
    expect(result.skipped).toEqual([
      { kind: "documented-status", reason: "No concrete documented response statuses are available." },
      { kind: "body-example", reason: "No parseable JSON response example is available." },
      { kind: "missing-auth", reason: "The endpoint is not marked as using authentication." },
      {
        kind: "missing-required",
        reason: "No required path or query input can be safely omitted; request-body requiredness is not imported.",
      },
    ]);
  });

  test("does not copy response example values into assertions", () => {
    const result = generateRecommendedCases({
      ...importedEndpoint,
      responseDefinitions: [{
        status: "200",
        description: "Authenticated",
        example: JSON.stringify({ token: "top-secret", nested: { password: "hidden" } }),
      }],
    });

    const persisted = JSON.stringify(result.cases);
    expect(persisted).not.toContain("top-secret");
    expect(persisted).not.toContain("hidden");
    expect(persisted).toContain("nested.password");
  });

  test("skips documented statuses that no safe request variant can induce", () => {
    const result = generateRecommendedCases({
      ...importedEndpoint,
      url: "/users",
      pathParams: {},
      queryParams: [],
      responseDefinitions: [
        { status: "200", description: "OK" },
        { status: "201", description: "Alternate success" },
        { status: "500", description: "Failure" },
      ],
    });

    expect(result.cases.filter((testCase) => testCase.name.startsWith("Documented")))
      .toHaveLength(1);
    expect(result.skipped).toEqual(expect.arrayContaining([
      expect.objectContaining({ reason: expect.stringContaining("status 201") }),
      expect.objectContaining({ reason: expect.stringContaining("status 500") }),
    ]));
  });

  test("treats path templates and disabled required queries as required input", () => {
    const result = generateRecommendedCases({
      id: "required-input",
      name: "Required",
      method: "GET",
      url: "/users/{id}",
      body: "",
      queryParams: [{ name: "mode", value: "", required: true, enabled: false }],
    });

    expect(result.cases).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Missing required input" }),
    ]));
  });
});
