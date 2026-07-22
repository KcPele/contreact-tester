import { describe, expect, test } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { planBulkGeneration } from "./bulk-cases";

const endpoints: EndpointConfig[] = [
  {
    id: "users",
    backendId: "backend-one",
    name: "Users",
    method: "GET",
    url: "/users/{id}",
    body: "",
    responseDefinitions: [
      { status: "200", description: "OK", example: '{"id":"1"}' },
      { status: "404", description: "Missing" },
    ],
  },
  {
    id: "health",
    backendId: "backend-one",
    name: "Health",
    method: "GET",
    url: "/health",
    body: "",
  },
];

describe("planBulkGeneration", () => {
  test("reports new, existing, and skipped totals per selected endpoint", () => {
    const firstUsersPlan = planBulkGeneration({
      endpoints,
      existingCases: [],
      selectedEndpointIds: ["users"],
      hasAuthentication: false,
      responseTimeLimitMs: 1_500,
    });
    const existing = firstUsersPlan.endpoints[0].cases.slice(0, 1);

    const plan = planBulkGeneration({
      endpoints,
      existingCases: existing,
      selectedEndpointIds: ["users", "health", "missing", "users"],
      hasAuthentication: false,
      responseTimeLimitMs: 1_500,
    });

    expect(plan.summary).toEqual({
      generated: 7,
      alreadyExisting: 1,
      skipped: 5,
    });
    expect(plan.endpoints.map((endpoint) => endpoint.endpointId)).toEqual([
      "users",
      "health",
    ]);
    expect(plan.endpoints[1]).toMatchObject({
      generated: 2,
      alreadyExisting: 0,
      skippedReasons: expect.arrayContaining([
        "No concrete documented response statuses are available.",
      ]),
    });
  });

  test("is idempotent once every generated case already exists", () => {
    const first = planBulkGeneration({
      endpoints,
      existingCases: [],
      selectedEndpointIds: endpoints.map((endpoint) => endpoint.id),
      hasAuthentication: true,
    });
    const existingCases = first.endpoints.flatMap((endpoint) => endpoint.cases);
    const second = planBulkGeneration({
      endpoints,
      existingCases,
      selectedEndpointIds: endpoints.map((endpoint) => endpoint.id),
      hasAuthentication: true,
    });

    expect(second.summary.generated).toBe(0);
    expect(second.summary.alreadyExisting).toBe(existingCases.length);
    expect(second.endpoints.flatMap((endpoint) => endpoint.cases))
      .toEqual(existingCases);
  });
});
