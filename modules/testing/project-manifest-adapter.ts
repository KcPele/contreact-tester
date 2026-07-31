import type { EndpointConfig } from "@/lib/endpoints/types";
import {
  applyTestingProjectImport,
  exportTestingProject,
  planTestingProjectImport,
  TestingProjectExportError,
  validateTestingProjectManifest,
  type ManifestValidationError,
  type PortableEndpointDefinition,
  type PortableTestEnvironment,
  type TestingProjectConflictPolicy,
  type TestingProjectExportSnapshot,
  type TestingProjectImportPreview,
  type TestingProjectManifest,
  type TestingProjectSnapshot,
} from "@/lib/testing/project-manifest";
import type {
  ApiTestCase,
  ApiTestDataTable,
  ApiTestEnvironment,
  ApiTestSuite,
} from "@/lib/testing/types";
import type { ApiTestWorkflowDefinition } from "@/lib/testing/workflow-definitions";
import type {
  ContractTestCase,
  ContractTestSuite,
} from "@/lib/testing/contract-types";
import type { JsonValue } from "@/lib/testing/types";
import type { QuarantineEntry } from "@/lib/testing/quarantine";
import type { AggregateAssertion } from "@/lib/testing/aggregate-assertions";
import type { SavedContract } from "@/modules/dashboard/types";

export type TestingProjectStoreSnapshot = {
  backend: { id: string; name: string };
  defaultBackendId: string;
  endpoints: readonly EndpointConfig[];
  testCases: readonly ApiTestCase[];
  suites: readonly ApiTestSuite[];
  workflows: readonly ApiTestWorkflowDefinition[];
  environments: readonly ApiTestEnvironment[];
  dataTables: readonly ApiTestDataTable[];
  /** Contract testing is optional; a workspace may have none. */
  contracts?: readonly SavedContract[];
  contractTestCases?: readonly ContractTestCase[];
  contractSuites?: readonly ContractTestSuite[];
  quarantine?: readonly QuarantineEntry[];
  aggregateAssertions?: readonly AggregateAssertion[];
};

export type TestingProjectStoreCollections = {
  endpoints: EndpointConfig[];
  testCases: ApiTestCase[];
  suites: ApiTestSuite[];
  workflows: ApiTestWorkflowDefinition[];
  environments: ApiTestEnvironment[];
  dataTables: ApiTestDataTable[];
};

export type TestingProjectUiResult<T> =
  | { ok: true; value: T }
  | { ok: false; errors: ManifestValidationError[] };

/**
 * Opaque key the runner maps to `CT_BASE_URL_BACKEND_BASE_URL`. Exported so the
 * UI can show the exact variable name instead of hardcoding a copy of it.
 */
export const PROJECT_BASE_URL_REFERENCE = "BACKEND_BASE_URL";

/**
 * Opaque key the runner maps to `CT_RPC_URL_CONTRACT_RPC_URL`. The endpoint
 * itself often carries an API key, so it never enters a committed project.
 */
export const PROJECT_RPC_REFERENCE = "CONTRACT_RPC_URL";

const currentSnapshotMetadata = {
  name: "contract-tester-import",
  version: "1",
  generatedAt: "1970-01-01T00:00:00.000Z",
} as const;

function endpointBelongsToBackend(
  endpoint: EndpointConfig,
  backendId: string,
  defaultBackendId: string
): boolean {
  return (endpoint.backendId ?? defaultBackendId) === backendId;
}

export function selectBackendTestingProject(
  source: TestingProjectStoreSnapshot
): TestingProjectExportSnapshot {
  const backendId = source.backend.id;
  const endpoints = source.endpoints.filter((endpoint) =>
    endpointBelongsToBackend(endpoint, backendId, source.defaultBackendId)
  );
  const endpointIds = new Set(endpoints.map((endpoint) => endpoint.id));
  return {
    backend: {
      id: backendId,
      name: source.backend.name,
      baseUrlReference: PROJECT_BASE_URL_REFERENCE,
    },
    endpoints: structuredClone(endpoints),
    testCases: structuredClone(
      source.testCases.filter((testCase) => endpointIds.has(testCase.endpointId))
    ),
    suites: structuredClone(
      source.suites.filter((suite) => suite.backendId === backendId)
    ),
    workflows: structuredClone(
      source.workflows.filter((workflow) => workflow.backendId === backendId)
    ),
    environments: structuredClone(
      source.environments.filter((environment) => environment.backendId === backendId)
    ),
    dataTables: structuredClone(
      source.dataTables.filter((table) => table.backendId === backendId)
    ),
    // Contracts are workspace-level, not backend-scoped, so every contract with
    // at least one test travels with the project.
    ...contractCollections(source),
    // Quarantine travels so CI excludes the same cases the app does; a gate
    // that disagreed with the dashboard would be worse than no gate.
    ...(source.quarantine && source.quarantine.length > 0
      ? { quarantine: structuredClone(source.quarantine) as QuarantineEntry[] }
      : {}),
    // Run thresholds travel for the same reason: the pipeline must gate on the
    // criteria the team agreed on, not on flags a pipeline author remembered.
    ...(source.aggregateAssertions && source.aggregateAssertions.length > 0
      ? {
          aggregateAssertions: structuredClone(
            source.aggregateAssertions
          ) as AggregateAssertion[],
        }
      : {}),
  };
}

/**
 * Only contracts that actually have tests are exported. Carrying an untested
 * contract would put an address and ABI in a committed file for no benefit.
 */
function contractCollections(source: TestingProjectStoreSnapshot) {
  const cases = source.contractTestCases ?? [];
  if (cases.length === 0) return {};
  const testedIds = new Set(cases.map((testCase) => testCase.contractId));
  const contracts = (source.contracts ?? []).filter((contract) => testedIds.has(contract.id));
  if (contracts.length === 0) return {};
  const keptIds = new Set(contracts.map((contract) => contract.id));
  return {
    contracts: contracts.map((contract) => ({
      id: contract.id,
      name: contract.name,
      address: contract.address,
      chainId: contract.chainId,
      abi: structuredClone(contract.abi) as unknown as JsonValue,
      rpcReference: PROJECT_RPC_REFERENCE,
    })),
    contractTestCases: structuredClone(
      cases.filter((testCase) => keptIds.has(testCase.contractId))
    ),
    contractSuites: structuredClone(
      (source.contractSuites ?? []).filter((suite) => keptIds.has(suite.contractId))
    ),
  };
}

export async function exportBackendTestingProject(
  source: TestingProjectStoreSnapshot,
  generatedAt: string
): Promise<TestingProjectUiResult<TestingProjectManifest>> {
  try {
    const manifest = await exportTestingProject(selectBackendTestingProject(source), {
      name: "contract-tester",
      version: "0.1.0",
      generatedAt,
    });
    return { ok: true, value: manifest };
  } catch (error) {
    return {
      ok: false,
      errors: error instanceof TestingProjectExportError
        ? [...error.errors]
        : [{
        path: "project",
        message: error instanceof Error ? error.message : "Project export failed",
      }],
    };
  }
}

function contentFromManifest(manifest: TestingProjectManifest): TestingProjectSnapshot {
  const { backend, endpoints, testCases, suites, workflows, environments, dataTables } = manifest;
  return structuredClone({
    backend, endpoints, testCases, suites, workflows, environments, dataTables,
  });
}

async function currentPortableSnapshot(
  source: TestingProjectStoreSnapshot
): Promise<TestingProjectUiResult<TestingProjectSnapshot>> {
  const result = await exportBackendTestingProject(
    source,
    currentSnapshotMetadata.generatedAt
  );
  return result.ok
    ? { ok: true, value: contentFromManifest(result.value) }
    : result;
}

function crossBackendCollisions(
  source: TestingProjectStoreSnapshot,
  manifest: TestingProjectManifest
): ManifestValidationError[] {
  const backendId = source.backend.id;
  const localEndpointIds = new Set(
    source.endpoints
      .filter((endpoint) => !endpointBelongsToBackend(
        endpoint,
        backendId,
        source.defaultBackendId
      ))
      .map((endpoint) => endpoint.id)
  );
  const backendEndpointIds = new Set(
    source.endpoints
      .filter((endpoint) => endpointBelongsToBackend(
        endpoint,
        backendId,
        source.defaultBackendId
      ))
      .map((endpoint) => endpoint.id)
  );
  const foreignCaseIds = new Set(
    source.testCases
      .filter((testCase) => !backendEndpointIds.has(testCase.endpointId))
      .map((testCase) => testCase.id)
  );
  const collections = [
    ["endpoints", manifest.endpoints, localEndpointIds],
    ["testCases", manifest.testCases, foreignCaseIds],
    ["suites", manifest.suites, new Set(source.suites.filter((item) => item.backendId !== backendId).map((item) => item.id))],
    ["workflows", manifest.workflows, new Set(source.workflows.filter((item) => item.backendId !== backendId).map((item) => item.id))],
    ["environments", manifest.environments, new Set(source.environments.filter((item) => item.backendId !== backendId).map((item) => item.id))],
    ["dataTables", manifest.dataTables, new Set(source.dataTables.filter((item) => item.backendId !== backendId).map((item) => item.id))],
  ] as const;
  return collections.flatMap(([path, incoming, foreignIds]) =>
    incoming.flatMap((item, index) => foreignIds.has(item.id) ? [{
      path: `${path}.${index}.id`,
      message: "ID collides with a definition owned by another backend",
    }] : [])
  );
}

export async function planBackendTestingProjectImport(
  source: TestingProjectStoreSnapshot,
  untrustedManifest: unknown,
  conflictPolicy: TestingProjectConflictPolicy
): Promise<TestingProjectUiResult<TestingProjectImportPreview>> {
  const validated = await validateTestingProjectManifest(untrustedManifest);
  if (!validated.ok) return validated;
  const collisions = crossBackendCollisions(source, validated.manifest);
  if (collisions.length > 0) return { ok: false, errors: collisions };
  const current = await currentPortableSnapshot(source);
  if (!current.ok) return current;
  const planned = await planTestingProjectImport(current.value, validated.manifest, {
    conflictPolicy,
  });
  return planned.ok
    ? { ok: true, value: planned.preview }
    : planned;
}

function endpointFromPortable(endpoint: PortableEndpointDefinition): EndpointConfig {
  return {
    id: endpoint.id,
    backendId: endpoint.backendId,
    name: endpoint.name,
    method: endpoint.method,
    url: endpoint.path,
    body: "",
    parameterDefinitions: endpoint.parameters.map((parameter) => ({ ...parameter })),
    ...(endpoint.requestContentType
      ? { requestContentType: endpoint.requestContentType }
      : {}),
    ...(endpoint.requestBody ? {
      requestBodyDefinition: { ...endpoint.requestBody },
    } : {}),
    responseDefinitions: endpoint.responses.map((response) => ({
      ...response,
      description: "Imported portable response definition",
    })),
  };
}

function environmentFromPortable(
  environment: PortableTestEnvironment
): ApiTestEnvironment {
  return {
    ...structuredClone(environment),
    secretReferences: environment.secretReferences.map((reference) => ({
      ...reference,
      source: "runtime" as const,
      reference: reference.name,
    })),
  };
}

function changedTargets(
  preview: TestingProjectImportPreview,
  entity: TestingProjectImportPreview["actions"][number]["entity"]
): Set<string> {
  return new Set(
    preview.actions
      .filter((action) => action.entity === entity && action.action !== "skip")
      .map((action) => action.targetId)
  );
}

function mergeChanged<T extends { id: string }>(
  current: readonly T[],
  imported: readonly T[],
  targets: ReadonlySet<string>
): T[] {
  return [
    ...current.filter((item) => !targets.has(item.id)).map((item) => structuredClone(item)),
    ...imported.filter((item) => targets.has(item.id)).map((item) => structuredClone(item)),
  ];
}

export function materializeTestingProjectImport(
  source: TestingProjectStoreSnapshot,
  preview: TestingProjectImportPreview
): TestingProjectStoreCollections {
  const next = preview.nextSnapshot;
  return {
    endpoints: mergeChanged(
      source.endpoints,
      next.endpoints.map(endpointFromPortable),
      changedTargets(preview, "endpoint")
    ),
    testCases: mergeChanged(
      source.testCases,
      next.testCases,
      changedTargets(preview, "testCase")
    ),
    suites: mergeChanged(
      source.suites,
      next.suites,
      changedTargets(preview, "suite")
    ),
    workflows: mergeChanged(
      source.workflows,
      next.workflows,
      changedTargets(preview, "workflow")
    ),
    environments: mergeChanged(
      source.environments,
      next.environments.map(environmentFromPortable),
      changedTargets(preview, "environment")
    ),
    dataTables: mergeChanged(
      source.dataTables,
      next.dataTables,
      changedTargets(preview, "dataTable")
    ),
  };
}

export async function applyBackendTestingProjectImport(
  source: TestingProjectStoreSnapshot,
  untrustedManifest: unknown,
  conflictPolicy: TestingProjectConflictPolicy
): Promise<TestingProjectUiResult<TestingProjectStoreCollections>> {
  const planned = await planBackendTestingProjectImport(
    source,
    untrustedManifest,
    conflictPolicy
  );
  if (!planned.ok) return planned;
  const current = await currentPortableSnapshot(source);
  if (!current.ok) return current;
  try {
    const nextSnapshot = await applyTestingProjectImport(current.value, untrustedManifest, {
      conflictPolicy,
    });
    return {
      ok: true,
      value: materializeTestingProjectImport(source, {
        ...planned.value,
        nextSnapshot,
      }),
    };
  } catch (error) {
    return {
      ok: false,
      errors: [{
        path: "project",
        message: error instanceof Error ? error.message : "Project import failed",
      }],
    };
  }
}
