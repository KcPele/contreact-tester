import { describe, expect, it } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import {
  analyzeUndocumentedBehaviour,
  countByKind,
  type UndocumentedFindingKind,
} from "./undocumented-behaviour";
import type { ApiTestRun, TestCaseRunResult } from "./types";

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
        contentType: "application/json",
        schema: {
          type: "object",
          properties: { id: { type: "integer" }, title: { type: "string" } },
          required: ["id"],
        },
      },
    ],
    ...overrides,
  };
}

function runWith(
  body: unknown,
  overrides: Partial<TestCaseRunResult> = {},
  headers: Record<string, string> = { "content-type": "application/json" }
): ApiTestRun {
  const result: TestCaseRunResult = {
    id: "result-1",
    testCaseId: "case-1",
    endpointId: "endpoint-1",
    testCaseName: "happy path",
    status: "passed",
    startedAt: "2026-07-31T00:00:00.000Z",
    completedAt: "2026-07-31T00:00:01.000Z",
    durationMs: 10,
    assertionResults: [],
    response: { status: 200, headers, body, durationMs: 10 },
    ...overrides,
  };
  return {
    id: "run-1",
    backendId: "backend-1",
    name: "run",
    trigger: "ci",
    status: "passed",
    startedAt: "2026-07-31T00:00:00.000Z",
    total: 1,
    passed: 1,
    failed: 0,
    errors: 0,
    skipped: 0,
    results: [result],
  };
}

function kinds(findings: { kind: UndocumentedFindingKind }[]): UndocumentedFindingKind[] {
  return findings.map((finding) => finding.kind);
}

describe("status documentation", () => {
  it("flags a status the endpoint never documents", () => {
    const report = analyzeUndocumentedBehaviour({
      endpoints: [endpoint()],
      run: runWith({ id: 1 }, { response: { status: 503, headers: {}, body: {}, durationMs: 5 } }),
    });
    expect(kinds(report.findings)).toEqual(["undocumented-status"]);
    expect(report.findings[0].detail).toContain("503");
  });

  it("accepts a wildcard class key", () => {
    const report = analyzeUndocumentedBehaviour({
      endpoints: [
        endpoint({ responseDefinitions: [{ status: "2XX", description: "ok" }] }),
      ],
      run: runWith({ id: 1 }),
    });
    expect(report.findings).toHaveLength(0);
  });

  it("does not let a lone default response claim every status is documented", () => {
    const report = analyzeUndocumentedBehaviour({
      endpoints: [
        endpoint({ responseDefinitions: [{ status: "default", description: "any" }] }),
      ],
      run: runWith({ id: 1 }),
    });
    expect(kinds(report.findings)).toEqual(["undocumented-status"]);
  });
});

describe("content type", () => {
  it("flags a documented type the response did not honour", () => {
    const report = analyzeUndocumentedBehaviour({
      endpoints: [endpoint()],
      run: runWith({ id: 1 }, {}, { "Content-Type": "text/html; charset=utf-8" }),
    });
    expect(kinds(report.findings)).toContain("undocumented-content-type");
  });

  it("ignores charset parameters", () => {
    const report = analyzeUndocumentedBehaviour({
      endpoints: [endpoint()],
      run: runWith({ id: 1 }, {}, { "content-type": "application/json; charset=utf-8" }),
    });
    expect(kinds(report.findings)).not.toContain("undocumented-content-type");
  });
});

describe("body fields", () => {
  it("flags a field the schema does not document", () => {
    const report = analyzeUndocumentedBehaviour({
      endpoints: [endpoint()],
      run: runWith({ id: 1, title: "hello", internalFlag: true }),
    });
    expect(kinds(report.findings)).toEqual(["undocumented-field"]);
    expect(report.findings[0].path).toBe("internalFlag");
  });

  it("flags a required field the response omitted", () => {
    const report = analyzeUndocumentedBehaviour({
      endpoints: [endpoint()],
      run: runWith({ title: "hello" }),
    });
    expect(kinds(report.findings)).toEqual(["missing-documented-field"]);
    expect(report.findings[0].path).toBe("id");
  });

  it("stays quiet when the schema allows extra properties", () => {
    const open = endpoint({
      responseDefinitions: [
        {
          status: "200",
          description: "ok",
          schema: {
            type: "object",
            properties: { id: { type: "integer" } },
            additionalProperties: true,
          },
        },
      ],
    });
    const report = analyzeUndocumentedBehaviour({
      endpoints: [open],
      run: runWith({ id: 1, extra: "value" }),
    });
    expect(report.findings).toHaveLength(0);
  });

  it("credits a field documented in any union branch", () => {
    const union = endpoint({
      responseDefinitions: [
        {
          status: "200",
          description: "ok",
          schema: {
            oneOf: [
              { type: "object", properties: { id: { type: "integer" } } },
              { type: "object", properties: { slug: { type: "string" } } },
            ],
          },
        },
      ],
    });
    const report = analyzeUndocumentedBehaviour({
      endpoints: [union],
      run: runWith({ slug: "hello" }),
    });
    expect(report.findings).toHaveLength(0);
  });

  it("descends into arrays and nested objects", () => {
    const nested = endpoint({
      responseDefinitions: [
        {
          status: "200",
          description: "ok",
          schema: {
            type: "object",
            properties: {
              items: {
                type: "array",
                items: { type: "object", properties: { id: { type: "integer" } } },
              },
            },
          },
        },
      ],
    });
    const report = analyzeUndocumentedBehaviour({
      endpoints: [nested],
      run: runWith({ items: [{ id: 1, secret: "x" }] }),
    });
    expect(report.findings[0].path).toBe("items.0.secret");
  });

  it("bounds how many findings one response can produce", () => {
    const body: Record<string, number> = {};
    for (let index = 0; index < 50; index += 1) body[`field${index}`] = index;
    const report = analyzeUndocumentedBehaviour({
      endpoints: [endpoint()],
      run: runWith(body),
      limits: { maxFieldFindingsPerResult: 5 },
    });
    expect(report.findings).toHaveLength(5);
  });
});

describe("coverage of the check itself", () => {
  it("reports an undocumented endpoint as unchecked rather than clean", () => {
    const report = analyzeUndocumentedBehaviour({
      endpoints: [endpoint({ responseDefinitions: [] })],
      run: runWith({ id: 1 }),
    });
    expect(report.findings).toHaveLength(0);
    expect(report.checked).toBe(0);
    expect(report.unchecked).toBe(1);
    expect(report.undocumentedEndpointIds).toEqual(["endpoint-1"]);
  });

  it("counts findings by kind", () => {
    const report = analyzeUndocumentedBehaviour({
      endpoints: [endpoint()],
      run: runWith({ title: "hello", extra: 1 }),
    });
    expect(countByKind(report)).toMatchObject({
      "undocumented-field": 1,
      "missing-documented-field": 1,
    });
  });
});
