import type { EndpointConfig } from "@/lib/endpoints/types";
import { normalizeAssertion } from "../assertion-normalization";
import { normalizeRequestMutationPlan } from "../request-mutation-normalization";
import type { ApiTestCase } from "../types";
import { digestTestingProjectContent, manifestContent } from "./canonical";
import {
  TESTING_PROJECT_SCHEMA_VERSION,
  type PortableEndpointDefinition,
  type TestingProjectExportSnapshot,
  type TestingProjectManifest,
} from "./types";
import { validateTestingProjectManifest } from "./validation";
import { compareCanonicalText } from "./internal";
import { sanitizePortableSchema } from "./schema";

export class TestingProjectExportError extends Error {
  readonly errors: ReadonlyArray<{ path: string; message: string }>;

  constructor(errors: ReadonlyArray<{ path: string; message: string }>) {
    super(errors.map((error) => `${error.path}: ${error.message}`).join("; "));
    this.name = "TestingProjectExportError";
    this.errors = errors;
  }
}

function byId<T extends { id: string }>(items: readonly T[]): T[] {
  return [...items].sort((left, right) => compareCanonicalText(left.id, right.id));
}

function endpointPath(endpoint: EndpointConfig): string {
  const withoutQuery = endpoint.url.split(/[?#]/, 1)[0];
  const networkPath = withoutQuery.match(/^\/\/[^/]*(\/.*)?$/);
  if (networkPath) return networkPath[1] || "/";
  const absolute = withoutQuery.match(/^[a-z][a-z\d+.-]*:\/\/[^/]*(\/.*)?$/i);
  return absolute ? absolute[1] || "/" : withoutQuery || "/";
}

/** Also used by the in-app mock server to reuse the same sanitised evidence. */
export function endpointDefinition(endpoint: EndpointConfig, backendId: string): PortableEndpointDefinition {
  return {
    id: endpoint.id,
    backendId,
    name: endpoint.name,
    method: endpoint.method,
    path: endpointPath(endpoint),
    ...(endpoint.requestContentType ? { requestContentType: endpoint.requestContentType } : {}),
    parameters: [...(endpoint.parameterDefinitions ?? [])]
      .sort((left, right) => compareCanonicalText(`${left.location}:${left.name}`, `${right.location}:${right.name}`))
      .map((parameter) => {
        const schema = sanitizePortableSchema(parameter.schema);
        return {
          name: parameter.name,
          location: parameter.location,
          required: parameter.required,
          ...(schema !== undefined ? { schema } : {}),
        };
      }),
    ...(endpoint.requestBodyDefinition ? {
      requestBody: (() => {
        const schema = sanitizePortableSchema(endpoint.requestBodyDefinition.schema);
        return {
        required: endpoint.requestBodyDefinition.required,
        ...(endpoint.requestBodyDefinition.contentType ? { contentType: endpoint.requestBodyDefinition.contentType } : {}),
        ...(schema !== undefined ? { schema } : {}),
        };
      })(),
    } : {}),
    responses: [...(endpoint.responseDefinitions ?? [])]
      .sort((left, right) => compareCanonicalText(`${left.status}:${left.contentType ?? ""}`, `${right.status}:${right.contentType ?? ""}`))
      .map((response) => {
        const schema = sanitizePortableSchema(response.schema);
        return {
          status: response.status,
          ...(response.contentType ? { contentType: response.contentType } : {}),
          ...(schema !== undefined ? { schema } : {}),
        };
      }),
  };
}

function normalizedCase(testCase: ApiTestCase): ApiTestCase {
  const assertions = testCase.assertions.map((assertion) => {
    const result = normalizeAssertion(assertion);
    if (!result.ok) throw new TestingProjectExportError(result.errors.map((error) => ({
      path: `testCases.${testCase.id}.assertions.${error.path}`,
      message: error.message,
    })));
    return result.assertion;
  }).sort((left, right) => compareCanonicalText(left.id, right.id));
  let requestMutationPlan = testCase.requestMutationPlan;
  if (requestMutationPlan !== undefined) {
    const result = normalizeRequestMutationPlan(requestMutationPlan);
    if (!result.ok) throw new TestingProjectExportError([{
      path: `testCases.${testCase.id}.requestMutationPlan`, message: result.reason,
    }]);
    requestMutationPlan = result.plan;
  }
  const normalized = { ...testCase, assertions };
  if (requestMutationPlan === undefined) {
    delete normalized.requestMutationPlan;
  } else {
    normalized.requestMutationPlan = requestMutationPlan;
  }
  return structuredClone(normalized);
}

export async function exportTestingProject(
  snapshot: TestingProjectExportSnapshot,
  generatedBy: TestingProjectManifest["generatedBy"]
): Promise<TestingProjectManifest> {
  const backendId = snapshot.backend.id;
  const unsigned = {
    schemaVersion: TESTING_PROJECT_SCHEMA_VERSION,
    generatedBy: structuredClone(generatedBy),
    backend: structuredClone(snapshot.backend),
    endpoints: byId(snapshot.endpoints).map((endpoint) => endpointDefinition(endpoint, endpoint.backendId ?? backendId)),
    testCases: byId(snapshot.testCases).map(normalizedCase),
    suites: byId(snapshot.suites).map((suite) => structuredClone(suite)),
    workflows: byId(snapshot.workflows).map((workflow) => structuredClone(workflow)),
    environments: byId(snapshot.environments).map((environment) => ({
      ...structuredClone(environment),
      variables: byId(environment.variables),
      secretReferences: byId(environment.secretReferences).map(({ id, name }) => ({ id, name })),
    })),
    ...(snapshot.contracts
      ? { contracts: byId(snapshot.contracts).map((contract) => structuredClone(contract)) }
      : {}),
    ...(snapshot.contractTestCases
      ? { contractTestCases: byId(snapshot.contractTestCases).map((entry) => structuredClone(entry)) }
      : {}),
    ...(snapshot.contractSuites
      ? { contractSuites: byId(snapshot.contractSuites).map((entry) => structuredClone(entry)) }
      : {}),
    dataTables: byId(snapshot.dataTables).map((table) => ({
      ...structuredClone(table),
      columns: [...table.columns].sort(compareCanonicalText),
      rows: byId(table.rows).map((row) => ({ ...structuredClone(row) })),
    })),
    // Gate policy travels with the project. Without this, CI would run the
    // cases the app quarantined and ignore the thresholds the team agreed on,
    // and the pipeline's verdict would not be the dashboard's verdict.
    ...(snapshot.quarantine && snapshot.quarantine.length > 0
      ? {
          quarantine: [...snapshot.quarantine].sort((left, right) =>
            compareCanonicalText(left.testCaseId, right.testCaseId)
          ),
        }
      : {}),
    ...(snapshot.aggregateAssertions && snapshot.aggregateAssertions.length > 0
      ? { aggregateAssertions: byId(snapshot.aggregateAssertions) }
      : {}),
  };
  const contentDigest = await digestTestingProjectContent(manifestContent(unsigned));
  const candidate = { ...unsigned, contentDigest } as TestingProjectManifest;
  const validated = await validateTestingProjectManifest(candidate);
  if (!validated.ok) throw new TestingProjectExportError(validated.errors);
  return validated.manifest;
}
