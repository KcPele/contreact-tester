import { describe, expect, test } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { endpointToAiOperation } from "./endpoint-operation";

describe("endpointToAiOperation", () => {
  test("maps bounded imported evidence without credential values", () => {
    const endpoint: EndpointConfig = {
      id: "endpoint-1",
      name: "Create user",
      method: "POST",
      url: "https://api.example.test/users/{id}?debug=true",
      body: '{"name":"Ada"}',
      requestContentType: "application/json",
      parameterDefinitions: [{
        name: "id",
        location: "path",
        required: true,
        schema: { type: "string", format: "uuid" },
        example: "user-1",
      }],
      requestBodyDefinition: {
        required: true,
        contentType: "application/json",
        schema: { type: "object", required: ["name"] },
        example: { name: "Ada" },
      },
      responseDefinitions: [{
        status: "201",
        description: "Created",
        contentType: "application/json",
        schema: { type: "object", required: ["id"] },
        example: '{"id":"user-1"}',
      }],
    };
    const operation = endpointToAiOperation(endpoint, { hasAuthentication: true });
    expect(operation).toMatchObject({
      endpointId: "endpoint-1",
      method: "POST",
      path: "/users/{id}",
      authentication: [{ kind: "unknown", location: "header", name: null }],
      requestBody: { schema: { type: "object", required: ["name"] } },
      responses: [{ status: "201", schema: { type: "object", required: ["id"] } }],
    });
    expect(JSON.stringify(operation)).not.toContain("authorization");
  });

  test("derives conservative metadata for manually configured endpoints", () => {
    const operation = endpointToAiOperation({
      id: "endpoint-2",
      name: "Search",
      method: "GET",
      url: "/search",
      body: "",
      queryParams: [{
        name: "q",
        value: "contract",
        required: true,
        enabled: true,
      }],
    }, { hasAuthentication: false });
    expect(operation.parameters).toEqual([{
      name: "q",
      location: "query",
      required: true,
      description: "",
      schema: { type: "string" },
      example: "contract",
    }]);
    expect(operation.requestBody).toBeNull();
    expect(operation.authentication).toEqual([]);
  });
});
