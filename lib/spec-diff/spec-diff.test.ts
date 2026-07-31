import { describe, expect, it } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { diffApiVersions, operationKey } from "./spec-diff";
import { diffSchemas } from "./schema-diff";
import type { SpecChangeKind } from "./types";

function endpoint(overrides: Partial<EndpointConfig> = {}): EndpointConfig {
  return {
    id: "endpoint-1",
    name: "Get post",
    method: "GET",
    url: "/posts/{id}",
    body: "",
    responseDefinitions: [
      {
        status: "200",
        description: "ok",
        schema: {
          type: "object",
          properties: { id: { type: "integer" }, title: { type: "string" } },
          required: ["id", "title"],
        },
      },
    ],
    ...overrides,
  };
}

function kinds(before: EndpointConfig[], after: EndpointConfig[]): SpecChangeKind[] {
  return diffApiVersions({ before, after }).changes.map((entry) => entry.kind);
}

function impactOf(
  before: EndpointConfig[],
  after: EndpointConfig[],
  kind: SpecChangeKind
): string | undefined {
  return diffApiVersions({ before, after }).changes.find((entry) => entry.kind === kind)?.impact;
}

describe("operation-level changes", () => {
  it("keys operations by method and path template", () => {
    expect(operationKey(endpoint({ url: "https://api.example.com/posts/{id}?x=1" }))).toBe(
      "GET /posts/{id}"
    );
  });

  it("treats a removed operation as breaking and an added one as additive", () => {
    expect(kinds([endpoint()], [])).toEqual(["operation-removed"]);
    expect(impactOf([endpoint()], [], "operation-removed")).toBe("breaking");
    expect(impactOf([], [endpoint()], "operation-added")).toBe("additive");
  });

  it("reports nothing for an unchanged operation", () => {
    expect(diffApiVersions({ before: [endpoint()], after: [endpoint()] }).changes).toEqual([]);
  });
});

describe("requests break when tightened", () => {
  const base = endpoint({
    parameterDefinitions: [
      { name: "id", location: "path", required: true, schema: { type: "string" } },
    ],
  });

  it("flags a new required parameter, but not a new optional one", () => {
    const withRequired = endpoint({
      parameterDefinitions: [
        ...base.parameterDefinitions!,
        { name: "tenant", location: "query", required: true },
      ],
    });
    expect(impactOf([base], [withRequired], "parameter-added-required")).toBe("breaking");

    const withOptional = endpoint({
      parameterDefinitions: [
        ...base.parameterDefinitions!,
        { name: "draft", location: "query", required: false },
      ],
    });
    expect(impactOf([base], [withOptional], "parameter-added-optional")).toBe("additive");
  });

  it("flags an optional parameter becoming required", () => {
    const optional = endpoint({
      parameterDefinitions: [{ name: "id", location: "path", required: false }],
    });
    expect(impactOf([optional], [base], "parameter-now-required")).toBe("breaking");
    expect(impactOf([base], [optional], "parameter-now-optional")).toBe("additive");
  });

  it("flags a parameter type change in either direction", () => {
    const integer = endpoint({
      parameterDefinitions: [
        { name: "id", location: "path", required: true, schema: { type: "integer" } },
      ],
    });
    expect(impactOf([base], [integer], "parameter-type-changed")).toBe("breaking");
  });

  it("treats a removed parameter as additive — servers ignore what they dropped", () => {
    const without = endpoint({ parameterDefinitions: [] });
    expect(impactOf([base], [without], "parameter-removed")).toBe("additive");
  });

  it("flags a request body becoming required", () => {
    const optional = endpoint({
      method: "POST",
      requestBodyDefinition: { required: false, schema: { type: "object" } },
    });
    const required = endpoint({
      method: "POST",
      requestBodyDefinition: { required: true, schema: { type: "object" } },
    });
    expect(impactOf([optional], [required], "request-body-now-required")).toBe("breaking");
    expect(impactOf([required], [optional], "request-body-now-optional")).toBe("additive");
  });
});

describe("responses break when loosened", () => {
  it("flags a removed documented status", () => {
    const without = endpoint({ responseDefinitions: [] });
    expect(impactOf([endpoint()], [without], "response-status-removed")).toBe("breaking");
  });

  it("flags a removed response property", () => {
    const without = endpoint({
      responseDefinitions: [
        {
          status: "200",
          description: "ok",
          schema: {
            type: "object",
            properties: { id: { type: "integer" } },
            required: ["id"],
          },
        },
      ],
    });
    expect(impactOf([endpoint()], [without], "schema-property-removed")).toBe("breaking");
  });

  it("flags a guaranteed response field becoming optional", () => {
    const loosened = endpoint({
      responseDefinitions: [
        {
          status: "200",
          description: "ok",
          schema: {
            type: "object",
            properties: { id: { type: "integer" }, title: { type: "string" } },
            required: ["id"],
          },
        },
      ],
    });
    // Exactly the change that produces `undefined` at a caller.
    expect(impactOf([endpoint()], [loosened], "schema-property-now-optional")).toBe("breaking");
  });

  it("treats a new response property as additive", () => {
    const extended = endpoint({
      responseDefinitions: [
        {
          status: "200",
          description: "ok",
          schema: {
            type: "object",
            properties: {
              id: { type: "integer" },
              title: { type: "string" },
              slug: { type: "string" },
            },
            required: ["id", "title"],
          },
        },
      ],
    });
    expect(impactOf([endpoint()], [extended], "schema-property-added")).toBe("additive");
  });

  it("flags a changed response content type", () => {
    const before = endpoint({
      responseDefinitions: [
        { status: "200", description: "ok", contentType: "application/json" },
      ],
    });
    const after = endpoint({
      responseDefinitions: [{ status: "200", description: "ok", contentType: "text/csv" }],
    });
    expect(impactOf([before], [after], "response-content-type-changed")).toBe("breaking");
  });
});

describe("the direction asymmetry", () => {
  const from = {
    type: "object",
    properties: { name: { type: "string" } },
    required: [] as string[],
  };
  const to = {
    type: "object",
    properties: { name: { type: "string" }, tenant: { type: "string" } },
    required: ["tenant"],
  };

  it("calls the same edit breaking on a request and additive on a response", () => {
    // The whole point: a new required field is a demand on a caller, but a
    // gift from a server. A tool that ignores direction gets one of these
    // exactly backwards.
    expect(diffSchemas(from, to, "request")[0].impact).toBe("breaking");
    expect(diffSchemas(from, to, "response").every((entry) => entry.impact === "additive")).toBe(
      true
    );
  });

  it("inverts enum changes too", () => {
    const narrow = { type: "string", enum: ["a"] };
    const wide = { type: "string", enum: ["a", "b"] };
    // Fewer accepted request values breaks a caller sending one of them.
    expect(diffSchemas(wide, narrow, "request")[0].impact).toBe("breaking");
    // More possible response values is a case the caller does not handle.
    expect(diffSchemas(narrow, wide, "response")[0].impact).toBe("breaking");
  });

  it("inverts constraint changes too", () => {
    const loose = { type: "string", maxLength: 100 };
    const tight = { type: "string", maxLength: 10 };
    expect(diffSchemas(loose, tight, "request")[0].impact).toBe("breaking");
    expect(diffSchemas(loose, tight, "response")[0].impact).toBe("additive");
    expect(diffSchemas(tight, loose, "response")[0].impact).toBe("breaking");
  });

  it("calls a type change breaking whichever way it points", () => {
    const text = { type: "string" };
    const number = { type: "integer" };
    expect(diffSchemas(text, number, "request")[0].impact).toBe("breaking");
    expect(diffSchemas(text, number, "response")[0].impact).toBe("breaking");
  });
});

describe("honesty about what it could not check", () => {
  it("reports an undocumented operation as unchecked, not clean", () => {
    const bare = endpoint({ responseDefinitions: [] });
    const report = diffApiVersions({ before: [bare], after: [bare] });
    expect(report.breaking).toBe(0);
    expect(report.unchecked).toEqual(["GET /posts/{id}"]);
  });

  it("counts compared operations separately from changed ones", () => {
    const report = diffApiVersions({ before: [endpoint()], after: [endpoint()] });
    expect(report.compared).toBe(1);
    expect(report.unchecked).toEqual([]);
  });

  it("is deterministic", () => {
    const before = [endpoint({ id: "b" }), endpoint({ id: "a", url: "/other" })];
    const after = [endpoint({ id: "a", url: "/other" })];
    expect(diffApiVersions({ before, after })).toEqual(diffApiVersions({ before, after }));
  });
});
