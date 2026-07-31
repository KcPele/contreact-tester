import type { EndpointConfig } from "@/lib/endpoints/types";
import { stableHash } from "@/lib/swagger/hash";
import { compareCodeUnits } from "../deterministic-order";
import type { ApiTestWorkflowDefinition, ApiTestWorkflowStep } from "../workflow-definitions";
import type { ApiTestCase, DeclarativeApiAssertion } from "../types";
import {
  identifierFieldFor,
  resourceFromPath,
  variableNameFor,
  type ResourceNaming,
} from "./stateful-naming";

/**
 * Ordered sequences, generated from the shape of the paths.
 *
 * Isolated cases can only test what an endpoint does to a resource someone else
 * created. Most real defects live between calls: an id that is returned but not
 * readable, an update that reports success and persists nothing, a delete that
 * leaves the resource fetchable. Those need create → read → update → delete in
 * one run, with the created identifier carried between steps.
 *
 * The delete runs in **teardown**, not as the last test. A sequence that leaks
 * a row on every failure poisons the environment it runs in, so cleanup has to
 * survive an earlier failure and a cancellation.
 */

export type StatefulResource = ResourceNaming & {
  collectionPath: string;
  itemPath: string;
  identifierParam: string;
  list?: EndpointConfig;
  create?: EndpointConfig;
  read?: EndpointConfig;
  update?: EndpointConfig;
  remove?: EndpointConfig;
};

export type StatefulSequencePlan = {
  resource: StatefulResource;
  workflow: ApiTestWorkflowDefinition;
  testCases: ApiTestCase[];
  /** Runtime variable the created identifier is carried in. */
  variable: string;
  /** Body path the identifier is read from. */
  identifierPath: string;
  /** Judgement calls a reviewer should check before trusting the sequence. */
  warnings: string[];
};

export type StatefulSequenceSkip = {
  collectionPath: string;
  reason: string;
};

export type StatefulSequenceResult = {
  plans: StatefulSequencePlan[];
  skipped: StatefulSequenceSkip[];
};

const GENERATED_AT = new Date(0).toISOString();

function pathOf(endpoint: EndpointConfig): string {
  const withoutOrigin = endpoint.url.replace(/^[a-z][a-z\d+.-]*:\/\/[^/]+/i, "");
  const withoutQuery = withoutOrigin.split("?")[0] ?? "";
  const trimmed = withoutQuery.replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : "/";
}

function segments(path: string): string[] {
  return path.split("/").filter((segment) => segment.length > 0);
}

function isTemplate(segment: string): boolean {
  return /^\{[^{}]+\}$/.test(segment);
}

function templateName(segment: string): string {
  return segment.slice(1, -1);
}

/**
 * Groups endpoints into `/things` and `/things/{id}` pairs.
 *
 * Only the final segment is allowed to be a template, so `/teams/{teamId}/posts`
 * still groups as a collection while `/posts/{id}/comments/{commentId}` groups
 * under its own collection rather than being mistaken for a post.
 */
export function detectStatefulResources(
  endpoints: readonly EndpointConfig[]
): StatefulResource[] {
  const collections = new Map<string, StatefulResource>();

  const ensure = (collectionPath: string, identifierParam: string): StatefulResource => {
    const existing = collections.get(collectionPath);
    if (existing) return existing;
    const naming = resourceFromPath(collectionPath);
    const created: StatefulResource = {
      ...naming,
      collectionPath,
      itemPath: `${collectionPath}/{${identifierParam}}`,
      identifierParam,
    };
    collections.set(collectionPath, created);
    return created;
  };

  const ordered = [...endpoints].sort((left, right) => compareCodeUnits(left.id, right.id));

  // Item paths are read first because they name the identifier parameter. A
  // collection seen first would register a placeholder, and every generated
  // path binding would then target the wrong parameter.
  for (const endpoint of ordered) {
    const parts = segments(pathOf(endpoint));
    const last = parts[parts.length - 1];
    if (parts.length < 2 || !isTemplate(last) || isTemplate(parts[parts.length - 2])) continue;
    const resource = ensure(`/${parts.slice(0, -1).join("/")}`, templateName(last));
    if (endpoint.method === "GET" && !resource.read) resource.read = endpoint;
    if ((endpoint.method === "PUT" || endpoint.method === "PATCH") && !resource.update) {
      resource.update = endpoint;
    }
    if (endpoint.method === "DELETE" && !resource.remove) resource.remove = endpoint;
  }

  for (const endpoint of ordered) {
    const parts = segments(pathOf(endpoint));
    if (parts.length === 0 || isTemplate(parts[parts.length - 1])) continue;
    const resource = ensure(`/${parts.join("/")}`, "id");
    if (endpoint.method === "POST" && !resource.create) resource.create = endpoint;
    if (endpoint.method === "GET" && !resource.list) resource.list = endpoint;
  }

  return [...collections.values()].sort((left, right) =>
    compareCodeUnits(left.collectionPath, right.collectionPath)
  );
}

function caseId(resource: StatefulResource, step: string): string {
  return `stateful-${stableHash(`${resource.collectionPath}:${step}`)}`;
}

function assertion(
  testCaseId: string,
  key: string,
  value: Omit<DeclarativeApiAssertion, "id" | "enabled">
): DeclarativeApiAssertion {
  return {
    ...value,
    id: `assertion-${stableHash(`${testCaseId}:${key}`)}`,
    enabled: true,
  } as DeclarativeApiAssertion;
}

function documentsStatus(endpoint: EndpointConfig, status: number): boolean {
  return (endpoint.responseDefinitions ?? []).some(
    (definition) => Number(definition.status.trim()) === status
  );
}

/** Documented success statuses, falling back to the method's conventional ones. */
function successStatuses(endpoint: EndpointConfig, fallback: number[]): number[] {
  const documented = (endpoint.responseDefinitions ?? [])
    .map((definition) => Number(definition.status.trim()))
    .filter((status) => Number.isInteger(status) && status >= 200 && status < 300);
  return documented.length > 0 ? [...new Set(documented)].sort((a, b) => a - b) : fallback;
}

function statefulCase(input: {
  resource: StatefulResource;
  endpoint: EndpointConfig;
  step: string;
  name: string;
  assertions: (testCaseId: string) => DeclarativeApiAssertion[];
  /** Substitutes the carried identifier into the path parameter. */
  bindIdentifier?: { param: string; variable: string };
}): ApiTestCase {
  const id = caseId(input.resource, input.step);
  return {
    id,
    endpointId: input.endpoint.id,
    name: input.name,
    enabled: true,
    requestVariant: "default",
    ...(input.bindIdentifier
      ? {
          requestMutationPlan: {
            version: 1 as const,
            mutations: [
              {
                id: `mutation-${stableHash(`${id}:path`)}`,
                kind: "set" as const,
                target: { location: "path" as const, name: input.bindIdentifier.param },
                value: `{{runtime.${input.bindIdentifier.variable}}}`,
              },
            ],
          },
        }
      : {}),
    assertions: input.assertions(id),
    source: "generated",
    createdAt: GENERATED_AT,
    updatedAt: GENERATED_AT,
  };
}

function step(input: {
  resource: StatefulResource;
  testCaseId: string;
  key: string;
  phase: ApiTestWorkflowStep["phase"];
  variable?: string;
  identifierPath?: string;
  requireVariable?: string;
}): ApiTestWorkflowStep {
  const id = `step-${stableHash(`${input.resource.collectionPath}:${input.key}`)}`;
  return {
    id,
    testCaseId: input.testCaseId,
    phase: input.phase,
    enabled: true,
    // Cleanup must still run when a run is cancelled mid-sequence, otherwise
    // every cancellation leaves a resource behind.
    safeAfterCancellation: input.phase === "teardown",
    extractions:
      input.variable && input.identifierPath
        ? [
            {
              id: `extraction-${stableHash(`${id}:${input.variable}`)}`,
              variable: input.variable,
              source: { kind: "body", path: input.identifierPath },
            },
          ]
        : [],
    conditions: input.requireVariable
      ? [
          {
            id: `condition-${stableHash(`${id}:${input.requireVariable}`)}`,
            source: "runtime",
            name: input.requireVariable,
            operator: "exists",
          },
        ]
      : [],
  };
}

function buildPlan(
  resource: StatefulResource,
  backendId: string,
  now: string
): StatefulSequencePlan | StatefulSequenceSkip {
  if (!resource.create) {
    return {
      collectionPath: resource.collectionPath,
      reason: "No POST on the collection, so nothing can be created to sequence over.",
    };
  }
  if (!resource.read && !resource.update && !resource.remove) {
    return {
      collectionPath: resource.collectionPath,
      reason: `No ${resource.itemPath} operation, so a created resource cannot be read back.`,
    };
  }

  const warnings: string[] = [];
  const identifier = identifierFieldFor(resource.create, resource.identifierParam);
  if (identifier.inferred) {
    warnings.push(
      `The create response documents no schema, so the identifier is assumed to be "${identifier.field}". Check it before running.`
    );
  }
  const variable = variableNameFor(resource, identifier.field);

  const testCases: ApiTestCase[] = [];
  const steps: ApiTestWorkflowStep[] = [];

  const createCase = statefulCase({
    resource,
    endpoint: resource.create,
    step: "create",
    name: `Create ${resource.singular}`,
    assertions: (id) => [
      assertion(id, "status", {
        kind: "status-in",
        label: `Creates the ${resource.singular}`,
        config: { statuses: successStatuses(resource.create!, [200, 201]) },
      }),
      assertion(id, "identifier", {
        kind: "body-path-exists",
        label: `Returns ${identifier.field}`,
        config: { path: identifier.field },
      }),
    ],
  });
  testCases.push(createCase);
  steps.push(
    step({
      resource,
      testCaseId: createCase.id,
      key: "create",
      phase: "test",
      variable,
      identifierPath: identifier.field,
    })
  );

  if (resource.read) {
    const readCase = statefulCase({
      resource,
      endpoint: resource.read,
      step: "read",
      name: `Read the created ${resource.singular}`,
      bindIdentifier: { param: resource.identifierParam, variable },
      assertions: (id) => [
        assertion(id, "status", {
          kind: "status-equals",
          label: "Reads it back",
          config: { status: 200 },
        }),
        // The carried value is text once templated, so asserting equality
        // against a numeric id would fail on type rather than on behaviour.
        assertion(id, "identifier", {
          kind: "body-path-exists",
          label: `Returns ${identifier.field}`,
          config: { path: identifier.field },
        }),
      ],
    });
    testCases.push(readCase);
    steps.push(
      step({ resource, testCaseId: readCase.id, key: "read", phase: "test", requireVariable: variable })
    );
  }

  if (resource.update) {
    const updateCase = statefulCase({
      resource,
      endpoint: resource.update,
      step: "update",
      name: `Update the created ${resource.singular}`,
      bindIdentifier: { param: resource.identifierParam, variable },
      assertions: (id) => [
        assertion(id, "status", {
          kind: "status-in",
          label: "Accepts the update",
          config: { statuses: successStatuses(resource.update!, [200, 204]) },
        }),
      ],
    });
    testCases.push(updateCase);
    steps.push(
      step({ resource, testCaseId: updateCase.id, key: "update", phase: "test", requireVariable: variable })
    );
  }

  if (resource.remove) {
    const deleteCase = statefulCase({
      resource,
      endpoint: resource.remove,
      step: "delete",
      name: `Delete the created ${resource.singular}`,
      bindIdentifier: { param: resource.identifierParam, variable },
      assertions: (id) => [
        assertion(id, "status", {
          kind: "status-in",
          label: "Deletes it",
          config: { statuses: successStatuses(resource.remove!, [200, 202, 204]) },
        }),
      ],
    });
    testCases.push(deleteCase);
    steps.push(
      step({
        resource,
        testCaseId: deleteCase.id,
        key: "delete",
        phase: "teardown",
        requireVariable: variable,
      })
    );

    if (resource.read) {
      if (documentsStatus(resource.read, 404)) {
        const goneCase = statefulCase({
          resource,
          endpoint: resource.read,
          step: "gone",
          name: `The deleted ${resource.singular} is gone`,
          bindIdentifier: { param: resource.identifierParam, variable },
          assertions: (id) => [
            assertion(id, "status", {
              kind: "status-equals",
              label: "Reads back as missing",
              config: { status: 404 },
            }),
          ],
        });
        testCases.push(goneCase);
        steps.push(
          step({
            resource,
            testCaseId: goneCase.id,
            key: "gone",
            phase: "teardown",
            requireVariable: variable,
          })
        );
      } else {
        warnings.push(
          `${resource.itemPath} documents no 404, so the sequence cannot check that the delete took effect.`
        );
      }
    }
  } else {
    warnings.push(
      `No DELETE on ${resource.itemPath}, so this sequence leaves the ${resource.singular} it creates behind.`
    );
  }

  return {
    resource,
    variable,
    identifierPath: identifier.field,
    warnings,
    testCases,
    workflow: {
      id: `stateful-workflow-${stableHash(resource.collectionPath)}`,
      backendId,
      name: `${resource.title} lifecycle`,
      description: `Create, read, update, and delete a ${resource.singular} in one run, carrying the created identifier between steps.`,
      enabled: true,
      // A read that runs after a failed create tests nothing and reports a
      // second, misleading failure.
      stopOnFailure: true,
      steps,
      createdAt: now,
      updatedAt: now,
    },
  };
}

export function generateStatefulSequences(input: {
  backendId: string;
  endpoints: readonly EndpointConfig[];
  now?: string;
}): StatefulSequenceResult {
  const now = input.now ?? GENERATED_AT;
  const plans: StatefulSequencePlan[] = [];
  const skipped: StatefulSequenceSkip[] = [];
  for (const resource of detectStatefulResources(input.endpoints)) {
    const built = buildPlan(resource, input.backendId, now);
    if ("reason" in built) skipped.push(built);
    else plans.push(built);
  }
  return { plans, skipped };
}

export function describeSequence(plan: StatefulSequencePlan): string[] {
  return plan.workflow.steps.map((entry) => {
    const testCase = plan.testCases.find((item) => item.id === entry.testCaseId);
    return `${entry.phase === "teardown" ? "teardown" : "test"}: ${testCase?.name ?? entry.testCaseId}`;
  });
}
