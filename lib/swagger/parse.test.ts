import { describe, expect, test } from "vitest";
import { parseOpenApiText } from "./parse";

describe("parseOpenApiText", () => {
  test("normalizes OpenAPI 3 parameters, servers, bodies, security and responses", () => {
    const spec = parseOpenApiText(
      JSON.stringify({
        openapi: "3.1.0",
        info: { title: "Example API" },
        servers: [
          {
            url: "https://{region}.example.com/v1",
            variables: { region: { default: "eu" } },
          },
        ],
        security: [{ apiKey: [] }],
        components: {
          securitySchemes: {
            apiKey: { type: "apiKey", in: "header", name: "x-api-key" },
          },
          schemas: {
            UserInput: {
              type: "object",
              properties: {
                name: { type: "string", example: "Ada" },
                createdAt: { type: "string", format: "date-time" },
              },
            },
          },
        },
        paths: {
          "/users/{id}": {
            parameters: [
              { name: "id", in: "path", required: true, schema: { default: "42" } },
            ],
            post: {
              tags: ["users"],
              summary: "Update user",
              parameters: [
                { name: "id", in: "path", required: true, example: "7" },
                {
                  name: "page",
                  in: "query",
                  schema: { type: "integer", minimum: 1, maximum: 100, default: 2 },
                },
              ],
              requestBody: {
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/UserInput" },
                  },
                },
              },
              responses: {
                "200": {
                  description: "Updated",
                  content: {
                    "application/json": {
                      schema: {
                        type: "object",
                        required: ["ok"],
                        properties: { ok: { type: "boolean" } },
                      },
                      example: { ok: true },
                    },
                  },
                },
              },
            },
          },
        },
      })
    );

    expect(spec.baseUrls).toEqual(["https://eu.example.com/v1"]);
    expect(spec.operations).toHaveLength(1);
    const operation = spec.operations[0];
    expect(operation.pathParams).toEqual({ id: "7" });
    expect(operation.queryParams[0]).toMatchObject({ name: "page", value: "2", enabled: true });
    expect(operation.parameterDefinitions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        name: "page",
        location: "query",
        schema: { type: "integer", minimum: 1, maximum: 100, default: 2 },
      }),
    ]));
    expect(operation.headers).toEqual({ "x-api-key": "" });
    expect(JSON.parse(operation.bodyTemplate)).toEqual({
      name: "Ada",
      createdAt: "1970-01-01T00:00:00.000Z",
    });
    expect(operation.requestBodyDefinition).toMatchObject({
      required: false,
      contentType: "application/json",
      schema: {
        type: "object",
        properties: {
          name: { type: "string", example: "Ada" },
          createdAt: { type: "string", format: "date-time" },
        },
      },
    });
    expect(JSON.parse(operation.responses[0].example!)).toEqual({ ok: true });
    expect(operation.responses[0].schema).toEqual({
      type: "object",
      required: ["ok"],
      properties: { ok: { type: "boolean" } },
    });
  });

  test("normalizes Swagger 2.0 host, body parameters and responses", () => {
    const spec = parseOpenApiText(
      JSON.stringify({
        swagger: "2.0",
        info: { title: "Legacy API" },
        schemes: ["https"],
        host: "legacy.example.com",
        basePath: "/api",
        consumes: ["application/json"],
        produces: ["application/json"],
        paths: {
          "/jobs": {
            post: {
              parameters: [
                {
                  name: "body",
                  in: "body",
                  schema: {
                    type: "object",
                    properties: { amount: { type: "integer", default: 10 } },
                  },
                },
              ],
              responses: {
                "201": {
                  description: "Created",
                  schema: { type: "object", properties: { id: { type: "string" } } },
                },
              },
            },
          },
        },
      })
    );

    expect(spec.baseUrls).toEqual(["https://legacy.example.com/api"]);
    expect(spec.operations[0].requestContentType).toBe("application/json");
    expect(spec.operations[0].requestBodyDefinition?.schema).toEqual({
      type: "object",
      properties: { amount: { type: "integer", default: 10 } },
    });
    expect(JSON.parse(spec.operations[0].bodyTemplate)).toEqual({ amount: 10 });
    expect(JSON.parse(spec.operations[0].responses[0].example!)).toEqual({ id: "" });
    expect(spec.operations[0].responses[0].schema).toEqual({
      type: "object",
      properties: { id: { type: "string" } },
    });
  });

  test("terminates recursive schemas and preserves deterministic examples", () => {
    const spec = parseOpenApiText(
      JSON.stringify({
        openapi: "3.0.3",
        info: { title: "Recursive API" },
        components: {
          schemas: {
            Node: {
              type: "object",
              properties: {
                at: { type: "string", format: "date-time" },
                next: { $ref: "#/components/schemas/Node" },
              },
            },
          },
        },
        paths: {
          "/nodes": {
            post: {
              requestBody: {
                content: {
                  "application/json": { schema: { $ref: "#/components/schemas/Node" } },
                },
              },
              responses: { "204": { description: "Done" } },
            },
          },
        },
      })
    );
    expect(JSON.parse(spec.operations[0].bodyTemplate)).toEqual({
      at: "1970-01-01T00:00:00.000Z",
      next: null,
    });
  });

  test("keeps bodyless method templates empty", () => {
    const spec = parseOpenApiText(
      JSON.stringify({
        openapi: "3.0.3",
        info: { title: "Bodyless API" },
        paths: {
          "/search": {
            get: {
              requestBody: {
                content: {
                  "application/json": { schema: { type: "object" } },
                },
              },
              responses: { "200": { description: "OK" } },
            },
          },
        },
      })
    );

    expect(spec.operations[0].bodyTemplate).toBe("");
    expect(spec.operations[0].requestContentType).toBeUndefined();
  });

  test("distinguishes same-title APIs hosted on different servers", () => {
    const makeSpec = (server: string) =>
      parseOpenApiText(
        JSON.stringify({
          openapi: "3.0.3",
          info: { title: "API" },
          servers: [{ url: server }],
          paths: {
            "/health": {
              get: { responses: { "200": { description: "OK" } } },
            },
          },
        })
      );

    expect(makeSpec("https://one.example").sourceId).not.toBe(
      makeSpec("https://two.example").sourceId
    );
  });
});
