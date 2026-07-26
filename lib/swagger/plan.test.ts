import { describe, expect, test } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { parseOpenApiText } from "./parse";
import { applyOpenApiImport, planOpenApiImport } from "./plan";

const source = parseOpenApiText(
  JSON.stringify({
    openapi: "3.0.3",
    info: { title: "Plan API" },
    paths: {
      "/items": {
        get: { summary: "List items", responses: { "200": { description: "OK" } } },
      },
    },
  })
);

describe("OpenAPI import planning", () => {
  test("creates, safely updates, and detects edited imports", () => {
    const firstPlan = planOpenApiImport(source, "backend-1", []);
    expect(firstPlan.actions[0].kind).toBe("create");
    const applied = applyOpenApiImport(
      [],
      firstPlan,
      new Set(["GET /items"]),
      new Set(),
      () => "endpoint-1"
    );
    expect(applied.created).toBe(1);

    const safePlan = planOpenApiImport(source, "backend-1", applied.endpoints);
    expect(safePlan.actions[0].kind).toBe("update");

    const edited: EndpointConfig[] = [
      { ...applied.endpoints[0], name: "My customized list" },
    ];
    const conflictPlan = planOpenApiImport(source, "backend-1", edited);
    expect(conflictPlan.actions[0]).toMatchObject({
      kind: "conflict",
      existingId: "endpoint-1",
    });
  });

  test("carries bounded schema metadata into imported endpoints", () => {
    const richSource = parseOpenApiText(JSON.stringify({
      openapi: "3.1.0",
      info: { title: "Rich API" },
      paths: {
        "/items/{id}": {
          get: {
            parameters: [{
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            }],
            responses: {
              "200": {
                description: "OK",
                content: {
                  "application/json": {
                    schema: { type: "array", minItems: 1, items: { type: "string" } },
                  },
                },
              },
            },
          },
        },
      },
    }));
    const endpoint = planOpenApiImport(richSource, "backend-1", []).actions[0].endpoint;
    expect(endpoint.parameterDefinitions?.[0]).toMatchObject({
      name: "id",
      location: "path",
      schema: { type: "string", format: "uuid" },
    });
    expect(endpoint.responseDefinitions?.[0].schema).toEqual({
      type: "array",
      minItems: 1,
      items: { type: "string" },
    });
  });

  test("does not overwrite a manual route unless the conflict is explicit", () => {
    const manual: EndpointConfig = {
      id: "manual",
      name: "Manual",
      method: "GET",
      url: "/items?limit=10",
      body: "",
      backendId: "backend-1",
    };
    const plan = planOpenApiImport(source, "backend-1", [manual]);
    expect(plan.actions[0].kind).toBe("conflict");
    const skipped = applyOpenApiImport(
      [manual],
      plan,
      new Set(["GET /items"]),
      new Set()
    );
    expect(skipped).toMatchObject({ created: 0, updated: 0, skipped: 1 });
    expect(skipped.endpoints[0]).toEqual(manual);
  });

  test("prefixes relative OpenAPI server paths onto imported routes", () => {
    const relativeSource = parseOpenApiText(
      JSON.stringify({
        openapi: "3.0.3",
        info: { title: "Relative API" },
        servers: [{ url: "/v2" }],
        paths: {
          "/items": {
            get: { responses: { "200": { description: "OK" } } },
          },
        },
      })
    );

    const plan = planOpenApiImport(relativeSource, "backend-1", [], {
      serverUrl: "/v2",
    });

    expect(plan.actions[0].endpoint.url).toBe("/v2/items");
  });

  test("honors a non-default server selected from the root server list", () => {
    const multiServerSource = parseOpenApiText(
      JSON.stringify({
        openapi: "3.0.3",
        info: { title: "Multi-server API" },
        servers: [
          { url: "https://production.example.com" },
          { url: "https://staging.example.com" },
        ],
        paths: {
          "/health": {
            get: { responses: { "200": { description: "OK" } } },
          },
        },
      })
    );

    const plan = planOpenApiImport(multiServerSource, "backend-1", [], {
      serverUrl: "https://staging.example.com",
    });

    expect(plan.actions[0].endpoint.url).toBe("https://staging.example.com/health");
    expect(plan.serverUrl).toBe("https://staging.example.com");
  });

  test("matches relative routes against the backend base path", () => {
    const existing: EndpointConfig = {
      id: "existing",
      name: "Existing",
      method: "GET",
      url: "https://api.example.com/v1/items",
      body: "",
      backendId: "backend-1",
    };

    const plan = planOpenApiImport(source, "backend-1", [existing], {
      profileBaseUrl: "https://api.example.com/v1",
    });

    expect(plan.actions[0]).toMatchObject({
      kind: "conflict",
      existingId: "existing",
    });
  });

  test("includes legacy endpoints owned by the default backend", () => {
    const legacy: EndpointConfig = {
      id: "legacy",
      name: "Legacy",
      method: "GET",
      url: "/items",
      body: "",
    };

    const plan = planOpenApiImport(source, "backend-1", [legacy], {
      defaultProfileId: "backend-1",
    });

    expect(plan.actions[0]).toMatchObject({
      kind: "conflict",
      existingId: "legacy",
    });
  });
});
