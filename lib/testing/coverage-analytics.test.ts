import { describe, expect, test } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import type { ApiTestCase } from "./types";
import { caseResult, testRun } from "./analytics-test-fixtures";
import { aggregateApiCoverage } from "./coverage-analytics";

function endpoint(
  id: string,
  overrides: Partial<EndpointConfig> = {}
): EndpointConfig {
  return {
    id,
    name: id,
    method: "GET",
    url: `/${id}`,
    body: "",
    ...overrides,
  };
}

function testCase(
  id: string,
  endpointId: string,
  variant: ApiTestCase["requestVariant"],
  expectedStatus = 200
): ApiTestCase {
  return {
    id,
    endpointId,
    name: id,
    enabled: true,
    requestVariant: variant,
    assertions: [{
      id: `${id}-status`,
      kind: "status-equals",
      label: "status",
      enabled: true,
      expected: expectedStatus,
    }],
    source: "manual",
    createdAt: "2026-07-22T00:00:00.000Z",
    updatedAt: "2026-07-22T00:00:00.000Z",
  };
}

describe("aggregateApiCoverage", () => {
  test("aggregates operation, method, documented-status, negative, and live coverage", () => {
    const users = endpoint("users", {
      method: "POST",
      url: "/users/{id}",
      queryParams: [{ name: "verbose", value: "", required: true, enabled: true }],
      responseDefinitions: [
        { status: "200", description: "ok" },
        { status: "404", description: "missing" },
        { status: "default", description: "fallback" },
      ],
      importMeta: {
        sourceId: "spec",
        sourceTitle: "API",
        sourceHash: "hash",
        operationKey: "POST /users/{id}",
        baselineHash: "baseline",
        importedAt: "2026-07-22T00:00:00.000Z",
      },
    });
    const health = endpoint("health");
    const cases = [
      testCase("happy", "users", "default", 200),
      testCase("auth", "users", "without-auth", 401),
      testCase("required", "users", "missing-required", 404),
      testCase("invalid", "users", "invalid-types", 422),
    ];
    const report = aggregateApiCoverage({
      endpoints: [users, health],
      testCases: cases,
      runs: [testRun("run", [caseResult("happy", "passed", {
        endpointId: "users",
        responseStatus: 200,
      })])],
      applicability: {
        users: {
          authentication: "applicable",
          requiredInput: "applicable",
          typedInput: "applicable",
        },
        health: {
          authentication: "not-applicable",
          requiredInput: "not-applicable",
          typedInput: "not-applicable",
        },
      },
    });

    expect(report.endpoints.find(({ endpointId }) => endpointId === "users")).toMatchObject({
      operation: "covered",
      documentedStatuses: {
        state: "covered",
        documented: [200, 404],
        covered: [200, 404],
      },
      authNegative: "covered",
      requiredInput: "covered",
      invalidType: "covered",
      liveExercised: "covered",
    });
    expect(report.endpoints.find(({ endpointId }) => endpointId === "health")).toMatchObject({
      operation: "uncovered",
      documentedStatuses: { state: "unknown" },
      authNegative: "not-applicable",
      requiredInput: "not-applicable",
      invalidType: "not-applicable",
      liveExercised: "uncovered",
    });
    expect(report.aggregate.operations).toMatchObject({
      covered: 1,
      uncovered: 1,
      basisPoints: 5_000,
    });
    expect(report.aggregate.methods).toMatchObject({
      covered: 1,
      uncovered: 1,
      basisPoints: 5_000,
    });
    expect(JSON.parse(JSON.stringify(report))).toEqual(report);
  });

  test("reports unknown applicability instead of inferring auth or typed coverage", () => {
    const report = aggregateApiCoverage({
      endpoints: [endpoint("manual")],
      testCases: [testCase("happy", "manual", "default")],
      runs: [],
    });
    const [coverage] = report.endpoints;

    expect(coverage).toMatchObject({
      authNegative: "unknown",
      requiredInput: "unknown",
      invalidType: "unknown",
      documentedStatuses: { state: "unknown" },
    });
    expect(report.aggregate.authNegative).toMatchObject({
      known: 0,
      unknown: 1,
      basisPoints: null,
    });
  });

  test("does not count disabled cases or transport errors as live exercises", () => {
    const disabled = { ...testCase("disabled", "endpoint", "default"), enabled: false };
    const noAssertions = {
      ...testCase("empty", "endpoint", "default"),
      assertions: [],
    };
    const report = aggregateApiCoverage({
      endpoints: [endpoint("endpoint")],
      testCases: [disabled, noAssertions],
      runs: [testRun("run", [caseResult("disabled", "error", {
        endpointId: "endpoint",
      })])],
    });

    expect(report.endpoints[0]).toMatchObject({
      operation: "uncovered",
      liveExercised: "uncovered",
    });
  });
});
