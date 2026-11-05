import type { EndpointConfig } from "@/lib/endpoints/types";
import type { ApiTestCase } from "@/lib/testing/types";

export const COVERAGE_FILTERS = [
  { value: "all", label: "All" },
  { value: "covered", label: "With tests" },
  { value: "uncovered", label: "No tests" },
] as const;
export type CoverageFilter = (typeof COVERAGE_FILTERS)[number]["value"];

export function countCasesByEndpoint(cases: readonly Pick<ApiTestCase, "endpointId">[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const testCase of cases) {
    counts.set(testCase.endpointId, (counts.get(testCase.endpointId) ?? 0) + 1);
  }
  return counts;
}

export function filterByCoverage(
  endpoints: readonly EndpointConfig[],
  counts: ReadonlyMap<string, number>,
  coverage: CoverageFilter
): EndpointConfig[] {
  if (coverage === "all") return [...endpoints];
  const wantCovered = coverage === "covered";
  return endpoints.filter((endpoint) => (counts.get(endpoint.id) ?? 0) > 0 === wantCovered);
}

/** Imported endpoints are often named "GET /path"; showing that beside the path is noise. */
export function endpointDisplayName(endpoint: Pick<EndpointConfig, "method" | "name" | "url">): string | null {
  const name = endpoint.name.trim();
  if (!name) return null;
  const normalized = name.replace(/\s+/g, " ").toLowerCase();
  const generated = `${endpoint.method} ${endpoint.url}`.toLowerCase();
  return normalized === generated || normalized === endpoint.url.toLowerCase() ? null : name;
}
