import { describe, expect, it } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { parseCollectionText } from "./index";
import { planCollectionImport, statusTestFor } from "./plan";
import { templatePath } from "./shared";

const postman = {
  info: { name: "Shop", schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json" },
  variable: [{ key: "baseUrl", value: "https://api.shop.dev" }],
  auth: { type: "bearer" },
  item: [
    {
      name: "Users",
      item: [
        {
          name: "Get user",
          request: {
            method: "GET",
            url: { raw: "{{baseUrl}}/users/:userId?expand=orders", variable: [{ key: "userId", value: "42" }] },
            header: [{ key: "Accept", value: "application/json" }, { key: "Authorization", value: "Bearer secret" }],
          },
          response: [{ code: 200, body: "{\"id\":42}" }],
        },
        {
          name: "Create user",
          request: { method: "POST", url: "{{baseUrl}}/users", body: { mode: "raw", raw: "{\"name\":\"a\"}", options: { raw: { language: "json" } } } },
        },
      ],
    },
    { name: "Login form", request: { method: "POST", url: "{{authUrl}}/login", body: { mode: "urlencoded", urlencoded: [{ key: "user", value: "x" }] } } },
  ],
};

const har = {
  log: {
    entries: [
      { _resourceType: "document", request: { method: "GET", url: "https://app.shop.dev/", headers: [] }, response: { status: 200 } },
      { _resourceType: "script", request: { method: "GET", url: "https://app.shop.dev/main.js", headers: [] }, response: { status: 200 } },
      { _resourceType: "fetch", request: { method: "GET", url: "https://api.shop.dev/orders/101?page=1", headers: [{ name: "cookie", value: "sid=1" }, { name: "x-tenant", value: "acme" }] }, response: { status: 200, content: { mimeType: "application/json", text: "[]" } } },
      { _resourceType: "fetch", request: { method: "GET", url: "https://api.shop.dev/orders/102", headers: [] }, response: { status: 404, content: { mimeType: "application/json", text: "{}" } } },
      { _resourceType: "preflight", request: { method: "OPTIONS", url: "https://api.shop.dev/orders", headers: [] }, response: { status: 204 } },
      { _resourceType: "xhr", request: { method: "POST", url: "https://api.shop.dev/orders", headers: [{ name: "Authorization", value: "Bearer t" }], postData: { mimeType: "application/json", text: "{\"qty\":1}" } }, response: { status: 201 } },
    ],
  },
};

describe("Postman import", () => {
  it("flattens folders, resolves variables, templates paths and drops credentials", () => {
    const collection = parseCollectionText(JSON.stringify(postman));
    expect(collection.format).toBe("postman");
    expect(collection.suggestedBaseUrl).toBe("https://api.shop.dev");
    const [get, create, login] = collection.requests;
    expect(get).toMatchObject({ method: "GET", path: "/users/{userId}", folder: "Users", origin: "https://api.shop.dev", pathParams: { userId: "42" } });
    expect(get!.queryParams).toEqual([{ name: "expand", value: "orders", required: false, enabled: true }]);
    expect(get!.headers).toEqual({ accept: "application/json" });
    expect(create).toMatchObject({ method: "POST", contentType: "application/json", body: "{\n  \"name\": \"a\"\n}" });
    expect(login!.path).toBe("/login");
    expect(login!.warnings.join(" ")).toContain("{{authUrl}}");
    expect(collection.warnings.join(" ")).toContain("auth settings were not imported");
  });
});

describe("HAR import", () => {
  it("keeps API calls only, merges ids into one template and strips cookies", () => {
    const collection = parseCollectionText(JSON.stringify(har));
    expect(collection.format).toBe("har");
    expect(collection.requests.map((request) => `${request.method} ${request.path}`)).toEqual(["GET /orders/{orderId}", "POST /orders"]);
    const orders = collection.requests[0]!;
    expect(orders.examples.map((example) => example.status)).toEqual([200, 404]);
    expect(orders.headers).toEqual({ "x-tenant": "acme" });
    expect(collection.requests[1]!.headers).toEqual({});
  });
});

describe("planCollectionImport", () => {
  it("makes same-origin URLs relative and flags duplicates", () => {
    const collection = parseCollectionText(JSON.stringify(har));
    const existing: EndpointConfig[] = [{ id: "e1", name: "x", method: "GET", url: "/orders/{id}", body: "", backendId: "b1" }];
    const plan = planCollectionImport(collection, { profileId: "b1", baseUrl: "https://api.shop.dev", existing });
    expect(plan[0]).toMatchObject({ duplicateOf: "e1", endpoint: { url: "/orders/{orderId}", backendId: "b1" } });
    expect(plan[1]!.duplicateOf).toBeUndefined();
    const elsewhere = planCollectionImport(collection, { profileId: "b1", baseUrl: "https://other.dev", existing: [] });
    expect(elsewhere[0]!.endpoint.url).toBe("https://api.shop.dev/orders/{orderId}");
  });

  it("creates a status test from the first successful response", () => {
    const collection = parseCollectionText(JSON.stringify(har));
    expect(statusTestFor(collection.requests[0]!)?.assertions[0]).toMatchObject({ kind: "status-equals", expected: 200 });
    expect(statusTestFor({ ...collection.requests[0]!, examples: [{ status: 500 }] })).toBeNull();
  });
});

describe("templatePath", () => {
  it("turns numbers, UUIDs and ObjectIds into named params", () => {
    expect(templatePath("/users/42/orders/3f2504e0-4f89-11d3-9a0c-0305e82c3301").path).toBe("/users/{userId}/orders/{orderId}");
    expect(templatePath("/docs/507f1f77bcf86cd799439011").path).toBe("/docs/{docId}");
  });
});
