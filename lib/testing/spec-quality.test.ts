import { describe, expect, it } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import {
  lintSpecQuality,
  pathParameterNames,
  pathTemplate,
  specQualityGrade,
  undocumentedChecklistStatuses,
  type SpecQualityRuleId,
} from "./spec-quality";

function endpoint(overrides: Partial<EndpointConfig> = {}): EndpointConfig {
  return {
    id: "endpoint-1",
    name: "List posts",
    method: "GET",
    url: "/posts",
    body: "",
    ...overrides,
  };
}

/** A fully documented GET, used as the baseline every test degrades from. */
function documentedGet(overrides: Partial<EndpointConfig> = {}): EndpointConfig {
  return endpoint({
    method: "GET",
    url: "/posts/{id}",
    parameterDefinitions: [
      {
        name: "id",
        location: "path",
        required: true,
        description: "Post identifier",
        schema: { type: "integer" },
      },
    ],
    responseDefinitions: [
      {
        status: "200",
        description: "The post",
        example: '{"id":1}',
        schema: { type: "object", properties: { id: { type: "integer" } } },
      },
      { status: "400", description: "Malformed identifier" },
      { status: "401", description: "Not authenticated" },
      { status: "403", description: "Not permitted" },
      { status: "404", description: "No such post" },
      { status: "500", description: "Server error" },
    ],
    ...overrides,
  });
}

function ruleIds(endpointConfig: EndpointConfig): SpecQualityRuleId[] {
  return lintSpecQuality([endpointConfig]).findings.map((finding) => finding.ruleId);
}

describe("path helpers", () => {
  it("strips origin and query from a URL", () => {
    expect(pathTemplate("https://api.example.com/posts/{id}?draft=1")).toBe("/posts/{id}");
  });

  it("extracts template parameter names", () => {
    expect(pathParameterNames("/teams/{teamId}/posts/{id}")).toEqual(["teamId", "id"]);
  });
});

describe("a fully documented operation", () => {
  it("produces no findings and scores full marks", () => {
    const report = lintSpecQuality([documentedGet()]);
    expect(report.findings).toEqual([]);
    expect(report.scoreBasisPoints).toBe(10_000);
    expect(report.grade).toBe("excellent");
  });
});

describe("rules", () => {
  it("flags an undeclared path parameter", () => {
    expect(ruleIds(documentedGet({ parameterDefinitions: [] }))).toContain(
      "path-parameter-declared"
    );
  });

  it("flags an untyped parameter and an undescribed one separately", () => {
    const findings = ruleIds(
      documentedGet({
        parameterDefinitions: [{ name: "id", location: "path", required: true }],
      })
    );
    expect(findings).toContain("parameter-schema");
    expect(findings).toContain("parameter-description");
  });

  it("flags a write method with no documented request body", () => {
    const post = endpoint({
      method: "POST",
      url: "/posts",
      responseDefinitions: [{ status: "201", description: "Created" }],
    });
    expect(ruleIds(post)).toContain("request-body-documented");
  });

  it("flags a request body with no schema", () => {
    const post = endpoint({
      method: "POST",
      url: "/posts",
      requestBodyDefinition: { required: true },
      responseDefinitions: [{ status: "201", description: "Created" }],
    });
    expect(ruleIds(post)).toContain("request-body-schema");
  });

  it("flags an operation that documents nothing", () => {
    const findings = ruleIds(endpoint({ responseDefinitions: [] }));
    expect(findings).toContain("response-documented");
    // Downstream response rules are not applicable, so they do not pile on.
    expect(findings).not.toContain("response-schema");
    expect(findings).not.toContain("response-description");
  });

  it("flags errors-only documentation with no success response", () => {
    const findings = ruleIds(
      documentedGet({
        responseDefinitions: [{ status: "404", description: "No such post" }],
      })
    );
    expect(findings).toContain("success-response-documented");
  });

  it("flags a success response with no schema", () => {
    expect(
      ruleIds(
        documentedGet({
          responseDefinitions: [{ status: "200", description: "The post", example: "{}" }],
        })
      )
    ).toContain("response-schema");
  });

  it("does not demand a schema for a bodiless status", () => {
    const remove = endpoint({
      method: "DELETE",
      url: "/posts/{id}",
      parameterDefinitions: [
        { name: "id", location: "path", required: true, description: "id", schema: { type: "integer" } },
      ],
      responseDefinitions: [
        { status: "204", description: "Deleted" },
        { status: "401", description: "Not authenticated" },
        { status: "403", description: "Not permitted" },
        { status: "404", description: "No such post" },
        { status: "500", description: "Server error" },
      ],
    });
    expect(ruleIds(remove)).not.toContain("response-schema");
    expect(ruleIds(remove)).not.toContain("success-response-documented");
  });

  it("flags an object schema that declares no properties", () => {
    expect(
      ruleIds(
        documentedGet({
          responseDefinitions: [
            { status: "200", description: "The post", example: "{}", schema: { type: "object" } },
          ],
        })
      )
    ).toContain("response-schema-properties");
  });

  it("flags missing examples and descriptions", () => {
    const findings = ruleIds(
      documentedGet({
        responseDefinitions: [
          { status: "200", description: "", schema: { type: "object", properties: { id: {} } } },
        ],
      })
    );
    expect(findings).toContain("response-description");
    expect(findings).toContain("response-example");
  });
});

describe("the status checklist", () => {
  it("names the statuses a method should document but does not", () => {
    const sparse = endpoint({
      method: "POST",
      url: "/posts",
      responseDefinitions: [{ status: "201", description: "Created" }],
    });
    expect(undocumentedChecklistStatuses(sparse)).toEqual([400, 401, 403, 409, 422, 500]);
  });

  it("accepts a documented class wildcard", () => {
    const wildcard = endpoint({
      method: "GET",
      url: "/posts",
      responseDefinitions: [
        { status: "200", description: "ok" },
        { status: "4XX", description: "client error" },
        { status: "5XX", description: "server error" },
      ],
    });
    expect(undocumentedChecklistStatuses(wildcard)).toEqual([]);
  });

  it("does not apply a checklist to OPTIONS", () => {
    const options = endpoint({
      method: "OPTIONS",
      url: "/posts",
      responseDefinitions: [{ status: "204", description: "ok" }],
    });
    expect(undocumentedChecklistStatuses(options)).toEqual([]);
    expect(ruleIds(options)).not.toContain("error-responses-documented");
  });
});

describe("scoring", () => {
  it("weights an error above a hint", () => {
    const missingSchema = lintSpecQuality([
      documentedGet({
        responseDefinitions: [
          { status: "200", description: "The post", example: "{}" },
          { status: "400", description: "Malformed identifier" },
          { status: "401", description: "Not authenticated" },
          { status: "403", description: "Not permitted" },
          { status: "404", description: "No such post" },
          { status: "500", description: "Server error" },
        ],
      }),
    ]);
    const missingDescriptions = lintSpecQuality([
      documentedGet({
        parameterDefinitions: [
          { name: "id", location: "path", required: true, schema: { type: "integer" } },
        ],
      }),
    ]);
    expect(missingSchema.scoreBasisPoints).toBeLessThan(
      missingDescriptions.scoreBasisPoints ?? 0
    );
  });

  it("reports a per-rule summary and per-endpoint scores", () => {
    const report = lintSpecQuality([documentedGet(), endpoint({ id: "endpoint-2" })]);
    expect(report.endpoints.map((entry) => entry.endpointId)).toEqual([
      "endpoint-1",
      "endpoint-2",
    ]);
    expect(report.endpoints[0].scoreBasisPoints).toBe(10_000);
    expect(report.endpoints[1].failedRules).toBeGreaterThan(0);
    const documented = report.rules.find((rule) => rule.ruleId === "response-documented");
    expect(documented).toMatchObject({ applicable: 2, failures: 1 });
  });

  it("returns an unknown grade when nothing is checkable", () => {
    const report = lintSpecQuality([]);
    expect(report.scoreBasisPoints).toBeNull();
    expect(report.grade).toBe("unknown");
    expect(specQualityGrade(null)).toBe("unknown");
  });

  it("bands the score", () => {
    expect(specQualityGrade(9_500)).toBe("excellent");
    expect(specQualityGrade(8_000)).toBe("good");
    expect(specQualityGrade(6_000)).toBe("fair");
    expect(specQualityGrade(1_000)).toBe("poor");
  });
});
