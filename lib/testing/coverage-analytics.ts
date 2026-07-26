import type { EndpointConfig, HttpMethod } from "@/lib/endpoints/types";
import { normalizeAssertion } from "./assertion-normalization";
import { ratioBasisPoints } from "./analytics-numbers";
import { compareCodeUnits } from "./deterministic-order";
import type { ApiTestCase, ApiTestRun } from "./types";

export type CoverageState =
  | "covered"
  | "uncovered"
  | "unknown"
  | "not-applicable";

export type CoverageApplicability = "applicable" | "not-applicable" | "unknown";

export type EndpointCoverageApplicability = {
  authentication?: CoverageApplicability;
  requiredInput?: CoverageApplicability;
  typedInput?: CoverageApplicability;
};

export type ApiCoverageInput = {
  endpoints: readonly EndpointConfig[];
  testCases: readonly ApiTestCase[];
  runs: readonly ApiTestRun[];
  applicability?: Readonly<Record<string, EndpointCoverageApplicability>>;
};

export type DocumentedStatusCoverage = {
  state: "covered" | "uncovered" | "unknown";
  documented: number[];
  covered: number[];
  uncovered: number[];
};

export type EndpointCoverage = {
  endpointId: string;
  operationKey: string;
  method: HttpMethod;
  operation: "covered" | "uncovered";
  documentedStatuses: DocumentedStatusCoverage;
  authNegative: CoverageState;
  requiredInput: CoverageState;
  invalidType: CoverageState;
  liveExercised: "covered" | "uncovered";
};

export type CoverageAggregateMetric = {
  covered: number;
  uncovered: number;
  known: number;
  unknown: number;
  notApplicable: number;
  basisPoints: number | null;
};

export type ApiCoverageReport = {
  schemaVersion: 1;
  endpointCount: number;
  endpoints: EndpointCoverage[];
  aggregate: {
    operations: CoverageAggregateMetric;
    methods: CoverageAggregateMetric;
    documentedStatuses: CoverageAggregateMetric;
    authNegative: CoverageAggregateMetric;
    requiredInput: CoverageAggregateMetric;
    invalidType: CoverageAggregateMetric;
    liveExercised: CoverageAggregateMetric;
  };
};

function concreteStatuses(endpoint: EndpointConfig): number[] {
  return [...new Set(
    (endpoint.responseDefinitions ?? [])
      .map(({ status }) => (/^[1-5]\d{2}$/.test(status) ? Number(status) : null))
      .filter((status): status is number => status !== null)
  )].sort((left, right) => left - right);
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
      return normalized.assertion.config.statuses;
    }
    return [];
  });
}

function isRunnableCoverageCase(testCase: ApiTestCase): boolean {
  return testCase.enabled && testCase.assertions.some(({ enabled }) => enabled);
}

function documentedStatusCoverage(
  endpoint: EndpointConfig,
  cases: readonly ApiTestCase[]
): DocumentedStatusCoverage {
  const documented = concreteStatuses(endpoint);
  if (documented.length === 0) {
    return { state: "unknown", documented: [], covered: [], uncovered: [] };
  }
  const asserted = new Set(cases.flatMap(assertedStatuses));
  const covered = documented.filter((status) => asserted.has(status));
  const uncovered = documented.filter((status) => !asserted.has(status));
  return {
    state: uncovered.length === 0 ? "covered" : "uncovered",
    documented,
    covered,
    uncovered,
  };
}

function applicabilityState(
  applicability: CoverageApplicability,
  covered: boolean
): CoverageState {
  if (applicability === "unknown") return "unknown";
  if (applicability === "not-applicable") return "not-applicable";
  return covered ? "covered" : "uncovered";
}

function requiredInputApplicability(
  endpoint: EndpointConfig,
  configured: CoverageApplicability | undefined
): CoverageApplicability {
  if (configured) return configured;
  const hasRequiredPath = /\{[^}]+\}/.test(endpoint.url);
  const hasRequiredQuery = (endpoint.queryParams ?? []).some(({ required }) => required);
  return hasRequiredPath || hasRequiredQuery ? "applicable" : "unknown";
}

function summarizeStates(states: readonly CoverageState[]): CoverageAggregateMetric {
  const covered = states.filter((state) => state === "covered").length;
  const uncovered = states.filter((state) => state === "uncovered").length;
  const known = covered + uncovered;
  return {
    covered,
    uncovered,
    known,
    unknown: states.filter((state) => state === "unknown").length,
    notApplicable: states.filter((state) => state === "not-applicable").length,
    basisPoints: known === 0 ? null : ratioBasisPoints(covered, known),
  };
}

function summarizeDocumentedStatuses(
  endpoints: readonly EndpointCoverage[]
): CoverageAggregateMetric {
  const covered = endpoints.reduce(
    (total, endpoint) => total + endpoint.documentedStatuses.covered.length,
    0
  );
  const uncovered = endpoints.reduce(
    (total, endpoint) => total + endpoint.documentedStatuses.uncovered.length,
    0
  );
  const known = covered + uncovered;
  return {
    covered,
    uncovered,
    known,
    unknown: endpoints.filter(({ documentedStatuses }) => documentedStatuses.state === "unknown").length,
    notApplicable: 0,
    basisPoints: known === 0 ? null : ratioBasisPoints(covered, known),
  };
}

function methodStates(endpoints: readonly EndpointCoverage[]): CoverageState[] {
  const methods = new Map<HttpMethod, boolean>();
  for (const endpoint of endpoints) {
    methods.set(
      endpoint.method,
      (methods.get(endpoint.method) ?? false) || endpoint.operation === "covered"
    );
  }
  return [...methods.entries()]
    .sort(([left], [right]) => compareCodeUnits(left, right))
    .map(([, covered]) => (covered ? "covered" : "uncovered"));
}

export function aggregateApiCoverage(input: ApiCoverageInput): ApiCoverageReport {
  const liveEndpointIds = new Set(
    input.runs.flatMap(({ results }) =>
      results.flatMap((result) => result.response ? [result.endpointId] : [])
    )
  );
  const endpoints = [...input.endpoints]
    .sort((left, right) => compareCodeUnits(left.id, right.id))
    .map((endpoint): EndpointCoverage => {
      const cases = input.testCases.filter(
        (testCase) =>
          isRunnableCoverageCase(testCase) && testCase.endpointId === endpoint.id
      );
      const applicability = input.applicability?.[endpoint.id] ?? {};
      return {
        endpointId: endpoint.id,
        operationKey:
          endpoint.importMeta?.operationKey ?? `${endpoint.method} ${endpoint.url}`,
        method: endpoint.method,
        operation: cases.length > 0 ? "covered" : "uncovered",
        documentedStatuses: documentedStatusCoverage(endpoint, cases),
        authNegative: applicabilityState(
          applicability.authentication ?? "unknown",
          cases.some(({ requestVariant }) => requestVariant === "without-auth")
        ),
        requiredInput: applicabilityState(
          requiredInputApplicability(endpoint, applicability.requiredInput),
          cases.some(({ requestVariant }) => requestVariant === "missing-required")
        ),
        invalidType: applicabilityState(
          applicability.typedInput ?? "unknown",
          cases.some(({ requestVariant }) => requestVariant === "invalid-types")
        ),
        liveExercised: liveEndpointIds.has(endpoint.id) ? "covered" : "uncovered",
      };
    });

  return {
    schemaVersion: 1,
    endpointCount: endpoints.length,
    endpoints,
    aggregate: {
      operations: summarizeStates(endpoints.map(({ operation }) => operation)),
      methods: summarizeStates(methodStates(endpoints)),
      documentedStatuses: summarizeDocumentedStatuses(endpoints),
      authNegative: summarizeStates(endpoints.map(({ authNegative }) => authNegative)),
      requiredInput: summarizeStates(endpoints.map(({ requiredInput }) => requiredInput)),
      invalidType: summarizeStates(endpoints.map(({ invalidType }) => invalidType)),
      liveExercised: summarizeStates(endpoints.map(({ liveExercised }) => liveExercised)),
    },
  };
}
