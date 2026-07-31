import { describe, expect, it } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import type { ApiTestCase } from "./types";
import {
  aggregateCoverageTaxonomy,
  COVERAGE_DIMENSIONS,
} from "./coverage-taxonomy";

function endpoint(id: string, overrides: Partial<EndpointConfig> = {}): EndpointConfig {
  return {
    id,
    name: `endpoint ${id}`,
    method: "GET",
    url: "/things",
    body: "",
    backendId: "b-1",
    ...overrides,
  } as EndpointConfig;
}

function testCase(
  id: string,
  assertions: Array<{ kind: string; config?: Record<string, unknown> }>,
  overrides: Partial<ApiTestCase> = {}
): ApiTestCase {
  return {
    id,
    endpointId: "e-1",
    name: id,
    enabled: true,
    requestVariant: "default",
    source: "manual",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    assertions: assertions.map((entry, index) => ({
      id: `${id}-${index}`,
      kind: entry.kind,
      label: entry.kind,
      enabled: true,
      config: entry.config ?? {},
    })),
    ...overrides,
  } as ApiTestCase;
}

const statusOk = { kind: "status-equals", config: { status: 200 } };

describe("aggregateCoverageTaxonomy — functional tier", () => {
  it("counts an endpoint as functionally covered once a runnable case exists", () => {
    const report = aggregateCoverageTaxonomy({
      endpoints: [endpoint("e-1")],
      testCases: [testCase("t-1", [statusOk])],
    });

    expect(report.functional).toMatchObject({ covered: 1, total: 1, basisPoints: 10_000 });
  });

  it("does not count a disabled case or one with no enabled assertions", () => {
    const report = aggregateCoverageTaxonomy({
      endpoints: [endpoint("e-1")],
      testCases: [
        testCase("t-1", [statusOk], { enabled: false }),
        testCase("t-2", []),
      ],
    });

    expect(report.functional.covered).toBe(0);
  });

  it("reports null rather than zero when there is nothing to measure", () => {
    const report = aggregateCoverageTaxonomy({ endpoints: [], testCases: [] });

    expect(report.functional.basisPoints).toBeNull();
    expect(report.productionGrade.basisPoints).toBeNull();
  });
});

describe("aggregateCoverageTaxonomy — dimensions", () => {
  it("credits each dimension from the assertion that proves it", () => {
    const report = aggregateCoverageTaxonomy({
      endpoints: [endpoint("e-1")],
      testCases: [
        testCase("t-1", [
          statusOk,
          { kind: "body-schema", config: { schema: {} } },
          { kind: "header-exists", config: { name: "x-request-id" } },
          { kind: "response-time-under", config: { maxMs: 500 } },
          { kind: "body-path-equals", config: { path: "id", value: 1 } },
        ]),
      ],
    });

    const [only] = report.endpoints;
    expect(only.dimensions).toMatchObject({
      routing: true,
      schema: true,
      headers: true,
      performance: true,
      dataIntegrity: true,
    });
  });

  it("separates presence from value: existence alone is not data integrity", () => {
    const report = aggregateCoverageTaxonomy({
      endpoints: [endpoint("e-1")],
      testCases: [testCase("t-1", [statusOk, { kind: "body-path-exists", config: { path: "id" } }])],
    });

    expect(report.endpoints[0].dimensions.dataIntegrity).toBe(false);
  });

  it("credits auth only when a without-auth case asserts a rejection", () => {
    const rejecting = aggregateCoverageTaxonomy({
      endpoints: [endpoint("e-1")],
      testCases: [testCase("t-1", [{ kind: "status-equals", config: { status: 401 } }], {
        requestVariant: "without-auth",
      })],
    });
    expect(rejecting.endpoints[0].dimensions.auth).toBe(true);

    // A without-auth case that expects success proves nothing about access control.
    const permissive = aggregateCoverageTaxonomy({
      endpoints: [endpoint("e-1")],
      testCases: [testCase("t-1", [statusOk], { requestVariant: "without-auth" })],
    });
    expect(permissive.endpoints[0].dimensions.auth).toBe(false);
  });

  it("credits the error body only on a negative case", () => {
    const negative = aggregateCoverageTaxonomy({
      endpoints: [endpoint("e-1")],
      testCases: [testCase("t-1", [
        { kind: "status-equals", config: { status: 422 } },
        { kind: "body-path-exists", config: { path: "error" } },
      ], { requestVariant: "missing-required" })],
    });
    expect(negative.endpoints[0].dimensions.errorBody).toBe(true);

    const positive = aggregateCoverageTaxonomy({
      endpoints: [endpoint("e-1")],
      testCases: [testCase("t-1", [statusOk, { kind: "body-path-exists", config: { path: "id" } }])],
    });
    expect(positive.endpoints[0].dimensions.errorBody).toBe(false);
  });

  it("lists uncovered dimensions as an actionable gap list", () => {
    const report = aggregateCoverageTaxonomy({
      endpoints: [endpoint("e-1")],
      testCases: [testCase("t-1", [statusOk])],
    });

    expect(report.endpoints[0].gaps).toEqual(
      COVERAGE_DIMENSIONS.filter((dimension) => dimension !== "routing")
    );
  });
});

describe("aggregateCoverageTaxonomy — aggregation", () => {
  it("averages the dimensions so one strong dimension cannot mask the rest", () => {
    const report = aggregateCoverageTaxonomy({
      endpoints: [endpoint("e-1")],
      testCases: [testCase("t-1", [statusOk])],
    });

    // Routing alone: 1 of 7 dimensions at 100%.
    expect(report.productionGrade.basisPoints).toBe(Math.round(10_000 / 7));
  });

  it("scores a dimension across endpoints, not across assertions", () => {
    const report = aggregateCoverageTaxonomy({
      endpoints: [endpoint("e-1"), endpoint("e-2")],
      testCases: [
        testCase("t-1", [statusOk]),
        testCase("t-2", [statusOk], { endpointId: "e-2" }),
        testCase("t-3", [statusOk, { kind: "body-schema", config: { schema: {} } }]),
      ],
    });

    const schema = report.dimensions.find((entry) => entry.dimension === "schema");
    expect(schema).toMatchObject({ covered: 1, total: 2, basisPoints: 5_000 });
  });

  it("orders endpoints deterministically", () => {
    const report = aggregateCoverageTaxonomy({
      endpoints: [endpoint("e-2"), endpoint("e-1")],
      testCases: [],
    });

    expect(report.endpoints.map((entry) => entry.endpointId)).toEqual(["e-1", "e-2"]);
  });

  it("ignores an endpoint's cases that belong to another endpoint", () => {
    const report = aggregateCoverageTaxonomy({
      endpoints: [endpoint("e-1")],
      testCases: [testCase("t-1", [statusOk], { endpointId: "other" })],
    });

    expect(report.functional.covered).toBe(0);
  });
});
