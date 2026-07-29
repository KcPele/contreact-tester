import { describe, expect, it } from "vitest";
import type { TestingProjectContent, PortableEndpointDefinition } from "@/lib/testing/project-manifest";
import { createEndpointMockHandler, createMockHandler, type MockEndpoint } from "./mock-handler";

function endpoint(overrides: Partial<PortableEndpointDefinition>): PortableEndpointDefinition {
  return {
    id: "e-1",
    backendId: "backend-1",
    name: "Endpoint",
    method: "GET",
    path: "/users",
    parameters: [],
    responses: [],
    ...overrides,
  } as PortableEndpointDefinition;
}

function content(endpoints: PortableEndpointDefinition[]): TestingProjectContent {
  return {
    backend: { id: "backend-1", name: "Core", baseUrlReference: "core" },
    endpoints,
    testCases: [],
    suites: [],
    workflows: [],
    environments: [],
    dataTables: [],
  } as TestingProjectContent;
}

const userSchema = {
  type: "object",
  required: ["id", "email"],
  properties: { id: { type: "integer" }, email: { type: "string", format: "email" } },
};

describe("createMockHandler", () => {
  it("serves the documented success response from its schema", () => {
    const handle = createMockHandler(content([
      endpoint({ responses: [{ status: "200", contentType: "application/json", schema: userSchema }] }),
    ]));

    const response = handle({ method: "GET", url: "/users" });

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toBe("application/json");
    const body = JSON.parse(response.body) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["email", "id"]);
  });

  it("prefers a 2xx response when several are documented", () => {
    const handle = createMockHandler(content([
      endpoint({
        responses: [
          { status: "404", schema: { type: "object" } },
          { status: "201", schema: { type: "object" } },
        ],
      }),
    ]));

    expect(handle({ method: "GET", url: "/users" }).status).toBe(201);
  });

  it("serves a specific documented status on request", () => {
    const handle = createMockHandler(content([
      endpoint({
        responses: [
          { status: "200", schema: { type: "object" } },
          { status: "404", schema: { type: "object", required: ["error"], properties: { error: { type: "string" } } } },
        ],
      }),
    ]));

    expect(handle({ method: "GET", url: "/users?__status=404" }).status).toBe(404);
  });

  it("refuses an undocumented status rather than inventing one", () => {
    const handle = createMockHandler(content([
      endpoint({ responses: [{ status: "200", schema: { type: "object" } }] }),
    ]));

    const response = handle({ method: "GET", url: "/users?__status=418" });

    expect(response.status).toBe(409);
    expect(JSON.parse(response.body)).toMatchObject({ documented: ["200"] });
  });

  it("matches templated paths and prefers the more literal route", () => {
    const handle = createMockHandler(content([
      endpoint({ id: "by-id", path: "/users/{id}", responses: [{ status: "200", schema: { type: "object", required: ["kind"], properties: { kind: { type: "string", const: "by-id" } } } }] }),
      endpoint({ id: "me", path: "/users/me", responses: [{ status: "200", schema: { type: "object", required: ["kind"], properties: { kind: { type: "string", const: "me" } } } }] }),
    ]));

    expect(JSON.parse(handle({ method: "GET", url: "/users/me" }).body)).toEqual({ kind: "me" });
    expect(JSON.parse(handle({ method: "GET", url: "/users/42" }).body)).toEqual({ kind: "by-id" });
  });

  it("answers 405 with an Allow header when the path exists but the method does not", () => {
    const handle = createMockHandler(content([
      endpoint({ method: "GET", responses: [{ status: "200", schema: { type: "object" } }] }),
      endpoint({ id: "e-2", method: "POST", responses: [{ status: "201", schema: { type: "object" } }] }),
    ]));

    const response = handle({ method: "DELETE", url: "/users" });

    expect(response.status).toBe(405);
    expect(response.headers.allow).toBe("GET, POST");
  });

  it("answers 404 for a path the project does not document", () => {
    const handle = createMockHandler(content([endpoint({})]));

    expect(handle({ method: "GET", url: "/absent" }).status).toBe(404);
  });

  it("returns 204 for a documented endpoint with no documented response", () => {
    const handle = createMockHandler(content([endpoint({ responses: [] })]));

    expect(handle({ method: "GET", url: "/users" }).status).toBe(204);
  });

  it("is reproducible across handlers so a mocked gate is stable", () => {
    const project = content([
      endpoint({ responses: [{ status: "200", schema: userSchema }] }),
    ]);

    const first = createMockHandler(project)({ method: "GET", url: "/users" });
    const second = createMockHandler(project)({ method: "GET", url: "/users" });

    expect(first.body).toBe(second.body);
  });
});

function mockEndpoint(responses: MockEndpoint["responses"]): MockEndpoint {
  return { id: "e-1", method: "GET", path: "/users", responses };
}

function handlerFor(responses: MockEndpoint["responses"]) {
  return createEndpointMockHandler([mockEndpoint(responses)], { seed: "seed" });
}

describe("documented examples and unknown schemas", () => {
  it("serves the specification's example verbatim in preference to synthesis", () => {
    const handle = handlerFor([{
      status: "200",
      contentType: "application/json",
      schema: userSchema,
      example: '{"id":7,"email":"real@example.com"}',
    }]);

    const response = handle({ method: "GET", url: "/users" });

    expect(JSON.parse(response.body)).toEqual({ id: 7, email: "real@example.com" });
  });

  it("falls back to synthesis when the example is blank", () => {
    const handle = handlerFor([{ status: "200", schema: userSchema, example: "   " }]);

    const body = JSON.parse(handle({ method: "GET", url: "/users" }).body) as Record<string, unknown>;

    expect(Object.keys(body).sort()).toEqual(["email", "id"]);
  });

  it("returns null rather than inventing a value for an untyped schema", () => {
    const handle = createMockHandler(content([
      endpoint({ responses: [{ status: "200", schema: {} }] }),
    ]));

    expect(handle({ method: "GET", url: "/users" }).body).toBe("null");
  });

  it("does not invent values for untyped properties of a documented object", () => {
    const handle = createMockHandler(content([
      endpoint({
        responses: [{
          status: "200",
          schema: { type: "object", required: ["result"], properties: { result: {} } },
        }],
      }),
    ]));

    expect(JSON.parse(handle({ method: "GET", url: "/users" }).body)).toEqual({ result: null });
  });
});
