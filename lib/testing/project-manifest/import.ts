import {
  canonicalStringify,
  digestTestingProjectContent,
  manifestContent,
} from "./canonical";
import type {
  ManifestValidationError,
  TestingProjectConflictPolicy,
  TestingProjectEntityKind,
  TestingProjectImportAction,
  TestingProjectImportPlanResult,
  TestingProjectImportPreview,
  TestingProjectManifest,
  TestingProjectSnapshot,
} from "./types";
import { TESTING_PROJECT_SCHEMA_VERSION } from "./types";
import { validateTestingProjectManifest } from "./validation";
import { compareCanonicalText } from "./internal";

type Entity = { id: string; name?: string };
type PlannedCollection<T extends Entity> = {
  actions: TestingProjectImportAction[];
  idMap: Map<string, string>;
  values: T[];
};

const entityOrder: TestingProjectEntityKind[] = [
  "endpoint", "testCase", "suite", "workflow", "environment", "dataTable",
  "contract", "contractTestCase", "contractSuite",
];

function renamedId(id: string, occupied: Set<string>): string {
  let ordinal = 1;
  let suffix = "~imported";
  let candidate = `${id.slice(0, 160 - suffix.length)}${suffix}`;
  while (occupied.has(candidate)) {
    ordinal += 1;
    suffix = `~imported-${ordinal}`;
    candidate = `${id.slice(0, 160 - suffix.length)}${suffix}`;
  }
  return candidate;
}

function planCollection<T extends Entity>(
  entity: TestingProjectEntityKind,
  current: readonly T[],
  incoming: readonly T[],
  policy: TestingProjectConflictPolicy
): PlannedCollection<T> {
  const occupied = new Set(current.map((item) => item.id));
  const idMap = new Map<string, string>();
  const actions: TestingProjectImportAction[] = [];
  const values: T[] = [];
  for (const item of incoming) {
    const collides = occupied.has(item.id);
    if (!collides) {
      occupied.add(item.id);
      idMap.set(item.id, item.id);
      values.push(structuredClone(item));
      actions.push({ entity, sourceId: item.id, targetId: item.id, action: "add" });
      continue;
    }
    if (policy === "skip") {
      idMap.set(item.id, item.id);
      actions.push({
        entity, sourceId: item.id, targetId: item.id, action: "skip",
        reason: "Existing definition is preserved by the default conflict policy",
      });
      continue;
    }
    if (policy === "replace") {
      idMap.set(item.id, item.id);
      values.push(structuredClone(item));
      actions.push({ entity, sourceId: item.id, targetId: item.id, action: "replace" });
      continue;
    }
    const targetId = renamedId(item.id, occupied);
    occupied.add(targetId);
    idMap.set(item.id, targetId);
    values.push({ ...structuredClone(item), id: targetId });
    actions.push({ entity, sourceId: item.id, targetId, action: "rename" });
  }
  return { actions, idMap, values };
}

function mergeCollection<T extends Entity>(
  current: readonly T[],
  planned: PlannedCollection<T>
): T[] {
  const replaced = new Set(planned.actions.filter((item) => item.action === "replace").map((item) => item.targetId));
  return [...current.filter((item) => !replaced.has(item.id)).map((item) => structuredClone(item)), ...planned.values]
    .sort((left, right) => compareCanonicalText(left.id, right.id));
}

function mapped(map: ReadonlyMap<string, string>, id: string): string {
  return map.get(id) ?? id;
}

/** Omits an optional collection entirely when empty, so digests stay stable. */
function optionalCollection<T>(key: string, entries: T[]): Record<string, T[]> {
  return entries.length > 0 ? { [key]: entries } : {};
}

function buildPreview(
  current: TestingProjectSnapshot,
  manifest: TestingProjectManifest,
  policy: TestingProjectConflictPolicy,
  baseSnapshotDigest: string
): TestingProjectImportPreview {
  const endpoints = planCollection("endpoint", current.endpoints, manifest.endpoints, policy);
  const incomingCases = manifest.testCases.map((testCase) => ({
    ...testCase, endpointId: mapped(endpoints.idMap, testCase.endpointId),
  }));
  const testCases = planCollection("testCase", current.testCases, incomingCases, policy);
  const incomingEnvironments = manifest.environments;
  const environments = planCollection("environment", current.environments, incomingEnvironments, policy);
  const dataTables = planCollection("dataTable", current.dataTables, manifest.dataTables, policy);
  const incomingSuites = manifest.suites.map((suite) => ({
    ...suite,
    testCaseIds: suite.testCaseIds.map((id) => mapped(testCases.idMap, id)),
  }));
  const suites = planCollection("suite", current.suites, incomingSuites, policy);
  const incomingWorkflows = manifest.workflows.map((workflow) => ({
    ...workflow,
    ...(workflow.environmentId ? { environmentId: mapped(environments.idMap, workflow.environmentId) } : {}),
    ...(workflow.dataTableId ? { dataTableId: mapped(dataTables.idMap, workflow.dataTableId) } : {}),
    steps: workflow.steps.map((step) => ({
      ...step, testCaseId: mapped(testCases.idMap, step.testCaseId),
    })),
  }));
  const workflows = planCollection("workflow", current.workflows, incomingWorkflows, policy);

  // Contract collections. A manifest predating contract testing omits them, in
  // which case an empty plan leaves whatever the workspace already holds.
  const contracts = planCollection(
    "contract", current.contracts ?? [], manifest.contracts ?? [], policy
  );
  const incomingContractCases = (manifest.contractTestCases ?? []).map((testCase) => ({
    ...testCase, contractId: mapped(contracts.idMap, testCase.contractId),
  }));
  const contractTestCases = planCollection(
    "contractTestCase", current.contractTestCases ?? [], incomingContractCases, policy
  );
  const incomingContractSuites = (manifest.contractSuites ?? []).map((suite) => ({
    ...suite,
    contractId: mapped(contracts.idMap, suite.contractId),
    testCaseIds: suite.testCaseIds.map((id) => mapped(contractTestCases.idMap, id)),
  }));
  const contractSuites = planCollection(
    "contractSuite", current.contractSuites ?? [], incomingContractSuites, policy
  );

  const actions = [endpoints, testCases, suites, workflows, environments, dataTables,
    contracts, contractTestCases, contractSuites]
    .flatMap((item) => item.actions)
    .sort((left, right) => entityOrder.indexOf(left.entity) - entityOrder.indexOf(right.entity) ||
      compareCanonicalText(left.sourceId, right.sourceId));
  return {
    schemaVersion: 1,
    backendId: manifest.backend.id,
    contentDigest: manifest.contentDigest,
    baseSnapshotDigest,
    conflictPolicy: policy,
    actions,
    nextSnapshot: {
      backend: structuredClone(current.backend),
      endpoints: mergeCollection(current.endpoints, endpoints),
      testCases: mergeCollection(current.testCases, testCases),
      suites: mergeCollection(current.suites, suites),
      workflows: mergeCollection(current.workflows, workflows),
      environments: mergeCollection(current.environments, environments),
      dataTables: mergeCollection(current.dataTables, dataTables),
      ...optionalCollection("contracts", mergeCollection(current.contracts ?? [], contracts)),
      ...optionalCollection(
        "contractTestCases", mergeCollection(current.contractTestCases ?? [], contractTestCases)
      ),
      ...optionalCollection(
        "contractSuites", mergeCollection(current.contractSuites ?? [], contractSuites)
      ),
      // Gate policy is replaced rather than merged. Quarantine and thresholds
      // are one agreed decision, and a union of two versions would produce a
      // policy nobody approved — including re-quarantining a case the
      // committed project deliberately released.
      ...optionalCollection("quarantine", structuredClone(manifest.quarantine ?? current.quarantine ?? [])),
      ...optionalCollection(
        "aggregateAssertions",
        structuredClone(manifest.aggregateAssertions ?? current.aggregateAssertions ?? [])
      ),
    },
  };
}

export async function planTestingProjectImport(
  current: TestingProjectSnapshot,
  untrustedManifest: unknown,
  options: { conflictPolicy?: TestingProjectConflictPolicy } = {}
): Promise<TestingProjectImportPlanResult> {
  const validated = await validateTestingProjectManifest(untrustedManifest);
  if (!validated.ok) return validated;
  if (current.backend.id !== validated.manifest.backend.id) {
    const errors: ManifestValidationError[] = [{
      path: "backend.id", message: "Manifest belongs to a different backend",
    }];
    return { ok: false, errors };
  }
  const policy = options.conflictPolicy ?? "skip";
  const baseSnapshotDigest = await digestTestingProjectContent(current);
  const preview = buildPreview(current, validated.manifest, policy, baseSnapshotDigest);
  return {
    ok: true,
    preview,
  };
}

export async function applyTestingProjectImport(
  current: TestingProjectSnapshot,
  untrustedManifest: unknown,
  options: { conflictPolicy?: TestingProjectConflictPolicy } = {}
): Promise<TestingProjectSnapshot> {
  const planned = await planTestingProjectImport(current, untrustedManifest, options);
  if (!planned.ok) {
    throw new Error(planned.errors.map((error) => `${error.path}: ${error.message}`).join("; "));
  }
  canonicalStringify(planned.preview.nextSnapshot);
  const unsigned = {
    schemaVersion: TESTING_PROJECT_SCHEMA_VERSION,
    generatedBy: {
      name: "contract-tester-import",
      version: "1",
      generatedAt: "1970-01-01T00:00:00.000Z",
    },
    ...planned.preview.nextSnapshot,
  };
  // The shared helper decides which collections are digested; restating the
  // field list here is how it drifted when contract collections were added.
  const contentDigest = await digestTestingProjectContent(manifestContent(unsigned));
  const validated = await validateTestingProjectManifest({ ...unsigned, contentDigest });
  if (!validated.ok) {
    throw new Error(validated.errors.map((error) => `${error.path}: ${error.message}`).join("; "));
  }
  const {
    backend, endpoints, testCases, suites, workflows, environments, dataTables,
    contracts, contractTestCases, contractSuites, quarantine, aggregateAssertions,
  } = validated.manifest;
  return structuredClone({
    backend, endpoints, testCases, suites, workflows, environments, dataTables,
    ...(contracts ? { contracts } : {}),
    ...(contractTestCases ? { contractTestCases } : {}),
    ...(contractSuites ? { contractSuites } : {}),
    ...(quarantine ? { quarantine } : {}),
    ...(aggregateAssertions ? { aggregateAssertions } : {}),
  });
}
