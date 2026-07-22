import type { EndpointConfig } from "@/lib/endpoints/types";
import type { ApiTestCase } from "./types";
import { generateRecommendedCases } from "./generate-cases";

export type BulkEndpointGeneration = {
  endpointId: string;
  endpointName: string;
  cases: ApiTestCase[];
  generated: number;
  alreadyExisting: number;
  skippedReasons: string[];
};

export type BulkGenerationPlan = {
  endpoints: BulkEndpointGeneration[];
  summary: {
    generated: number;
    alreadyExisting: number;
    skipped: number;
  };
};

export type BulkGenerationInput = {
  endpoints: EndpointConfig[];
  existingCases: ApiTestCase[];
  selectedEndpointIds: string[];
  hasAuthentication: boolean;
  responseTimeLimitMs?: number;
};

export function planBulkGeneration({
  endpoints,
  existingCases,
  selectedEndpointIds,
  hasAuthentication,
  responseTimeLimitMs,
}: BulkGenerationInput): BulkGenerationPlan {
  const selected = new Set(selectedEndpointIds);
  const existingIds = new Set(existingCases.map((testCase) => testCase.id));
  const plans = endpoints
    .filter((endpoint) => selected.has(endpoint.id))
    .map((endpoint): BulkEndpointGeneration => {
      const result = generateRecommendedCases(endpoint, {
        hasAuthentication,
        responseTimeLimitMs,
      });
      const alreadyExisting = result.cases.filter((testCase) =>
        existingIds.has(testCase.id)
      ).length;
      return {
        endpointId: endpoint.id,
        endpointName: endpoint.name,
        cases: result.cases,
        generated: result.cases.length - alreadyExisting,
        alreadyExisting,
        skippedReasons: result.skipped.map((skip) => skip.reason),
      };
    });

  return {
    endpoints: plans,
    summary: plans.reduce(
      (summary, endpoint) => ({
        generated: summary.generated + endpoint.generated,
        alreadyExisting: summary.alreadyExisting + endpoint.alreadyExisting,
        skipped: summary.skipped + endpoint.skippedReasons.length,
      }),
      { generated: 0, alreadyExisting: 0, skipped: 0 }
    ),
  };
}
