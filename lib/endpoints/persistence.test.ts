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
      requestContentType: "application/json",
      responseDefinitions: [{ status: "200", description: "OK" }],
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
      requestContentType: "application/json",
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
});
