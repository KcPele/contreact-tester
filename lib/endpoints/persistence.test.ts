import { describe, expect, test } from "vitest";
import { decodeEndpointHeaders, encodeEndpointHeaders } from "./persistence";

describe("endpoint metadata persistence", () => {
  test("round-trips request, response, and import metadata through headers JSON", () => {
    const stored = encodeEndpointHeaders({
      headers: { "x-api-key": "test" },
      pathParams: { id: "42" },
      queryParams: [
        { name: "page", value: "2", required: false, enabled: true },
      ],
      parameterDefinitions: [{
        name: "id",
        location: "path",
        required: true,
        schema: { type: "string", format: "uuid" },
      }],
      requestContentType: "application/json",
      requestBodyDefinition: {
        required: true,
        contentType: "application/json",
        schema: { type: "object", required: ["name"] },
      },
      responseDefinitions: [{
        status: "200",
        description: "OK",
        schema: { type: "object", properties: { id: { type: "string" } } },
      }],
      importMeta: {
        sourceId: "source",
        sourceTitle: "API",
        sourceHash: "hash",
        operationKey: "GET /items/{id}",
        baselineHash: "baseline",
        importedAt: "2026-07-21T00:00:00.000Z",
      },
    });
    expect(decodeEndpointHeaders(stored)).toMatchObject({
      headers: { "x-api-key": "test" },
      pathParams: { id: "42" },
      queryParams: [{ name: "page", value: "2", required: false, enabled: true }],
      parameterDefinitions: [{ name: "id", location: "path", required: true }],
      requestContentType: "application/json",
      requestBodyDefinition: { required: true, contentType: "application/json" },
      responseDefinitions: [{ status: "200", description: "OK" }],
      importMeta: { operationKey: "GET /items/{id}" },
    });
  });

  test("cannot inject endpoint fields through the reserved header", () => {
    const stored = encodeEndpointHeaders({
      headers: {
        authorization: "Bearer token",
        __contract_tester_endpoint_meta__: JSON.stringify({ id: "forged" }),
      },
    });

    expect(stored).toEqual({ authorization: "Bearer token" });
    expect(
      decodeEndpointHeaders({
        __contract_tester_endpoint_meta__: JSON.stringify({
          method: "DELETE",
          url: "https://attacker.invalid",
        }),
      })
    ).toEqual({ headers: {} });
  });

  test("drops unsafe or over-budget persisted schema evidence", () => {
    const unsafe = JSON.parse('{"parameterDefinitions":[{"name":"id","location":"query","required":false,"schema":{"__proto__":{"polluted":true}}}]}');
    expect(decodeEndpointHeaders({
      __contract_tester_endpoint_meta__: JSON.stringify(unsafe),
    })).toEqual({ headers: {} });

    expect(decodeEndpointHeaders({
      __contract_tester_endpoint_meta__: JSON.stringify({
        requestBodyDefinition: {
          required: true,
          schema: { type: "string", description: "x".repeat(131_073) },
        },
      }),
    })).toEqual({ headers: {} });
  });
});
