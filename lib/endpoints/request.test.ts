import { describe, expect, test } from "vitest";
import { materializeEndpointRequest } from "./request";
import type { EndpointConfig } from "./types";

describe("materializeEndpointRequest", () => {
  test("substitutes and encodes path, query, and header values", () => {
    const endpoint: EndpointConfig = {
      id: "one",
      name: "User",
      method: "GET",
      url: "/users/{id}?existing=yes",
      body: "",
      pathParams: { id: "person one" },
      queryParams: [
        { name: "wallet", value: "{{wallet}}", required: true, enabled: true },
        { name: "disabled", value: "no", required: false, enabled: false },
      ],
      headers: { "x-chain": "{{chainId}}" },
    };
    const request = materializeEndpointRequest(endpoint, {
      scalars: { wallet: "0xabc", chainId: 84532 },
      stepResponses: [],
    });
    expect(request.url).toBe("/users/person%20one?existing=yes&wallet=0xabc");
    expect(request.headers).toEqual({ "x-chain": "84532" });
    expect(request.bodyAllowed).toBe(false);
  });

  test("rejects missing required path values", () => {
    const endpoint: EndpointConfig = {
      id: "one",
      name: "User",
      method: "GET",
      url: "/users/{id}",
      body: "",
      pathParams: { id: "" },
    };
    expect(() =>
      materializeEndpointRequest(endpoint, { scalars: {}, stepResponses: [] })
    ).toThrow("path parameter");
  });

  test("serializes OpenAPI array and deep-object query styles", () => {
    const endpoint: EndpointConfig = {
      id: "search",
      name: "Search",
      method: "GET",
      url: "/search",
      body: "",
      queryParams: [
        {
          name: "tags",
          value: '["one","two"]',
          required: false,
          enabled: true,
          style: "form",
          explode: true,
        },
        {
          name: "filter",
          value: '{"status":"active","page":2}',
          required: false,
          enabled: true,
          style: "deepObject",
        },
      ],
    };

    const request = materializeEndpointRequest(endpoint, {
      scalars: {},
      stepResponses: [],
    });

    expect(request.url).toBe(
      "/search?tags=one&tags=two&filter%5Bstatus%5D=active&filter%5Bpage%5D=2"
    );
  });
});
