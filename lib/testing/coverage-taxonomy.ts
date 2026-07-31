import type { EndpointConfig } from "@/lib/endpoints/types";
import { ratioBasisPoints } from "./analytics-numbers";
import { normalizeAssertion } from "./assertion-normalization";
import { compareCodeUnits } from "./deterministic-order";
import type { AnyAssertionKind, ApiTestCase } from "./types";

/**
 * Two-tier coverage.
 *
 * A single endpoint-coverage percentage is a vanity number: it says an endpoint
 * was called, not that anything meaningful was checked. Splitting it turns
 * coverage into a work queue — an endpoint at full functional coverage with no
 * auth dimension is a specific, nameable gap rather than a rounding error.
 *
 * *Functional* answers "is this endpoint exercised at all".
 * *Production-grade* decomposes into seven independently reported dimensions.
 */

export const COVERAGE_DIMENSIONS = [
  "schema",
  "headers",
  "auth",
  "routing",
  "performance",
  "dataIntegrity",
  "errorBody",
] as const;

export type CoverageDimension = (typeof COVERAGE_DIMENSIONS)[number];

export const COVERAGE_DIMENSION_LABELS: Record<CoverageDimension, string> = {
  schema: "Schema",
  headers: "Headers",
  auth: "Auth",
  routing: "Routing",
  performance: "Performance",
  dataIntegrity: "Data integrity",
  errorBody: "Error body",
};

/**
 * Why a dimension counts as covered, so the UI can explain a gap rather than
 * only scoring it.
 */
export const COVERAGE_DIMENSION_HINTS: Record<CoverageDimension, string> = {
  schema: "Assert a response body schema, or a body-path type.",
  headers: "Assert a header, content type, or cookie.",
  auth: "Add a without-auth case asserting the rejection status.",
  routing: "Assert the status of a request that reaches this endpoint.",
  performance: "Assert a response time or payload-size budget.",
  dataIntegrity: "Assert a value, not just its presence or type.",
  errorBody: "Assert the body of a documented error response.",
};

/** Dimension credited by each assertion kind, ignoring case context. */
const KIND_DIMENSIONS: Partial<Record<AnyAssertionKind, CoverageDimension>> = {
  "body-schema": "schema",
  "body-path-schema": "schema",
  "body-path-type": "schema",
  "header-exists": "headers",
  "header-equals": "headers",
  "header-missing": "headers",
  "header-contains": "headers",
  "header-regex": "headers",
  "content-type": "headers",
  "cookie-exists": "headers",
  "cookie-attribute": "headers",
  "status-equals": "routing",
  "status-in": "routing",
  "status-class": "routing",
  "status-between": "routing",
  "status-not": "routing",
  "response-time-under": "performance",
  "payload-size": "performance",
  "body-path-equals": "dataIntegrity",
  "body-path-not-equals": "dataIntegrity",
  "body-path-contains": "dataIntegrity",
  "string-prefix": "dataIntegrity",
  "string-suffix": "dataIntegrity",
  "string-regex": "dataIntegrity",
  "string-length": "dataIntegrity",
  "numeric-gt": "dataIntegrity",
  "numeric-gte": "dataIntegrity",
  "numeric-lt": "dataIntegrity",
  "numeric-lte": "dataIntegrity",
  "numeric-between": "dataIntegrity",
  "numeric-approx": "dataIntegrity",
  "array-length": "dataIntegrity",
  "array-contains": "dataIntegrity",
  "array-contains-all": "dataIntegrity",
  "array-set-equals": "dataIntegrity",
  "array-order-equals": "dataIntegrity",
  "array-unique": "dataIntegrity",
  "object-size": "dataIntegrity",
  "object-contains": "dataIntegrity",
  "date-valid": "dataIntegrity",
  "date-before": "dataIntegrity",
  "date-after": "dataIntegrity",
  "date-within-window": "dataIntegrity",
  "date-freshness": "dataIntegrity",
};

/** Body-shaped kinds credit the error-body dimension on a negative case. */
const BODY_KINDS = new Set<AnyAssertionKind>([
  "body-schema",
  "body-path-schema",
  "body-path-exists",
  "body-path-equals",
  "body-path-type",
  "body-path-contains",
  "object-contains",
]);

export type EndpointTaxonomyCoverage = {
  endpointId: string;
  name: string;
  functional: boolean;
  dimensions: Record<CoverageDimension, boolean>;
  /** Dimensions with no covering assertion — the actionable list. */
  gaps: CoverageDimension[];
};

export type DimensionSummary = {
  dimension: CoverageDimension;
  covered: number;
  total: number;
  basisPoints: number | null;
};

export type CoverageTaxonomyReport = {
  schemaVersion: 1;
  endpointCount: number;
  functional: { covered: number; total: number; basisPoints: number | null };
  productionGrade: { basisPoints: number | null };
  dimensions: DimensionSummary[];
  endpoints: EndpointTaxonomyCoverage[];
};

function isNegativeCase(testCase: ApiTestCase): boolean {
  return testCase.requestVariant !== "default";
}

/**
 * An auth-negative case must also assert a rejection status; otherwise it only
 * proves the request was sent, not that access control held.
 */
function creditsAuth(testCase: ApiTestCase, statuses: readonly number[]): boolean {
  return testCase.requestVariant === "without-auth"
    && statuses.some((status) => status === 401 || status === 403);
}

function assertedStatuses(testCase: ApiTestCase): number[] {
  return testCase.assertions.flatMap((assertion) => {
    if (!assertion.enabled) return [];
    const normalized = normalizeAssertion(assertion);
    if (!normalized.ok) return [];
    if (normalized.assertion.kind === "status-equals") {
      return [normalized.assertion.config.status];
    }
    if (normalized.assertion.kind === "status-in") {
      return [...normalized.assertion.config.statuses];
    }
    return [];
  });
}

function emptyDimensions(): Record<CoverageDimension, boolean> {
  return Object.fromEntries(
    COVERAGE_DIMENSIONS.map((dimension) => [dimension, false])
  ) as Record<CoverageDimension, boolean>;
}

function coverEndpoint(
  endpoint: EndpointConfig,
  cases: readonly ApiTestCase[]
): EndpointTaxonomyCoverage {
  const dimensions = emptyDimensions();
  const runnable = cases.filter(
    (testCase) => testCase.enabled && testCase.assertions.some(({ enabled }) => enabled)
  );

  for (const testCase of runnable) {
    const statuses = assertedStatuses(testCase);
    if (creditsAuth(testCase, statuses)) dimensions.auth = true;

    for (const assertion of testCase.assertions) {
      if (!assertion.enabled) continue;
      const normalized = normalizeAssertion(assertion);
      if (!normalized.ok) continue;
      const kind = normalized.assertion.kind;

      const dimension = KIND_DIMENSIONS[kind];
      if (dimension) dimensions[dimension] = true;

      // Asserting the body of a documented failure is what proves an error
      // contract, so it is credited only on a negative case.
      if (isNegativeCase(testCase) && BODY_KINDS.has(kind)) {
        dimensions.errorBody = true;
      }
    }
  }

  const gaps = COVERAGE_DIMENSIONS.filter((dimension) => !dimensions[dimension]);
  return {
    endpointId: endpoint.id,
    name: endpoint.name,
    functional: runnable.length > 0,
    dimensions,
    gaps,
  };
}

export function aggregateCoverageTaxonomy(input: {
  endpoints: readonly EndpointConfig[];
  testCases: readonly ApiTestCase[];
}): CoverageTaxonomyReport {
  const byEndpoint = new Map<string, ApiTestCase[]>();
  for (const testCase of input.testCases) {
    const bucket = byEndpoint.get(testCase.endpointId);
    if (bucket) bucket.push(testCase);
    else byEndpoint.set(testCase.endpointId, [testCase]);
  }

  const endpoints = [...input.endpoints]
    .sort((left, right) => compareCodeUnits(left.id, right.id))
    .map((endpoint) => coverEndpoint(endpoint, byEndpoint.get(endpoint.id) ?? []));

  const total = endpoints.length;
  const functionalCovered = endpoints.filter(({ functional }) => functional).length;

  const dimensions: DimensionSummary[] = COVERAGE_DIMENSIONS.map((dimension) => {
    const covered = endpoints.filter((entry) => entry.dimensions[dimension]).length;
    return {
      dimension,
      covered,
      total,
      basisPoints: total === 0 ? null : ratioBasisPoints(covered, total),
    };
  });

  // Production-grade is the mean of the dimensions, so one strong dimension
  // cannot mask six absent ones.
  const known = dimensions.filter((entry) => entry.basisPoints !== null);
  const productionGrade = known.length === 0
    ? null
    : Math.round(
        known.reduce((sum, entry) => sum + (entry.basisPoints ?? 0), 0) / known.length
      );

  return {
    schemaVersion: 1,
    endpointCount: total,
    functional: {
      covered: functionalCovered,
      total,
      basisPoints: total === 0 ? null : ratioBasisPoints(functionalCovered, total),
    },
    productionGrade: { basisPoints: productionGrade },
    dimensions,
    endpoints,
  };
}
