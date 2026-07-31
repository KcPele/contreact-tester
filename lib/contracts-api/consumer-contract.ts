import type { EndpointConfig } from "@/lib/endpoints/types";
import { compareCodeUnits } from "@/lib/testing/deterministic-order";
import { pathTemplate } from "@/lib/testing/spec-quality";

/**
 * What a consumer actually depends on.
 *
 * A schema says which shapes are *legal*. A consumer contract says which shapes
 * somebody *relies on* — and those are different sets. A provider can stay
 * perfectly schema-valid while deleting the one field a consumer reads, which
 * is why "is the spec still valid?" is the wrong question before a deploy and
 * "does anything still depend on what I removed?" is the right one.
 *
 * Expectations are deliberately narrow: the statuses a consumer handles and the
 * response paths it reads. Recording everything a response *contained* would
 * make every field load-bearing and the contract useless.
 */

export type ConsumerExpectation = {
  id: string;
  /** `GET /posts/{id}` — matches the diff module's operation key. */
  operationKey: string;
  /** Statuses the consumer has code for. */
  statuses: number[];
  /** Response body paths the consumer reads. */
  readsPaths: string[];
  /** Request inputs the consumer sends, as `location:name`. */
  sendsParameters: string[];
  /** Request body paths the consumer sends. */
  sendsBodyPaths: string[];
  /** How many observed exchanges produced this expectation. */
  observations: number;
  lastSeenAt?: string;
};

export type ConsumerContract = {
  id: string;
  consumerName: string;
  providerBackendId: string;
  /** Semantic version of the contract itself, not of the API. */
  version: string;
  createdAt: string;
  updatedAt: string;
  expectations: ConsumerExpectation[];
};

export const CONSUMER_VIOLATION_KINDS = [
  "operation-missing",
  "status-undocumented",
  "response-field-missing",
  "required-input-added",
] as const;

export type ConsumerViolationKind = (typeof CONSUMER_VIOLATION_KINDS)[number];

export type ConsumerViolation = {
  kind: ConsumerViolationKind;
  consumerName: string;
  operationKey: string;
  detail: string;
  /** What the consumer would have to change if the provider ships this. */
  consumerImpact: string;
};

export type ConsumerVerification = {
  schemaVersion: 1;
  consumerName: string;
  violations: ConsumerViolation[];
  /** Expectations checked against a documented provider schema. */
  verified: number;
  /**
   * Expectations the provider documents too little to check. Reported so a
   * clean result is never mistaken for proof of compatibility.
   */
  unverifiable: string[];
  /** False when any violation exists. The deploy question, answered. */
  safeToDeploy: boolean;
};

export const CONSUMER_VIOLATION_LABELS: Record<ConsumerViolationKind, string> = {
  "operation-missing": "Operation removed",
  "status-undocumented": "Status no longer documented",
  "response-field-missing": "Field the consumer reads is gone",
  "required-input-added": "New required input the consumer does not send",
};

function schemaNode(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/**
 * Walks a dotted path through a schema, stepping into `items` for numeric
 * segments so a recorded path like `items.0.title` resolves against an array
 * schema rather than looking for a property literally named "0".
 */
export function schemaHasPath(schema: unknown, path: string): boolean {
  let current = schemaNode(schema);
  if (!current) return false;
  for (const segment of path.split(".")) {
    if (!current) return false;
    if (/^\d+$/.test(segment)) {
      current = schemaNode(current.items);
      continue;
    }
    const branches = ["oneOf", "anyOf", "allOf"].flatMap((key) => {
      const value = current?.[key];
      return Array.isArray(value) ? value : [];
    });
    const properties = schemaNode(current.properties);
    const direct = properties ? schemaNode(properties[segment]) : undefined;
    if (direct) {
      current = direct;
      continue;
    }
    // A union documents alternatives; a path present in any branch is documented.
    const branch = branches
      .map((entry) => schemaNode(entry))
      .map((entry) => schemaNode(schemaNode(entry?.properties)?.[segment]))
      .find(Boolean);
    if (branch) {
      current = branch;
      continue;
    }
    // An open schema promises nothing about unnamed fields but does not deny
    // them, so a read against one is not evidence of breakage.
    if (current.additionalProperties === true) return true;
    return false;
  }
  return true;
}

function operationKeyOf(endpoint: EndpointConfig): string {
  return `${endpoint.method} ${pathTemplate(endpoint.url)}`;
}

function documentedStatuses(endpoint: EndpointConfig): Set<number> {
  return new Set(
    (endpoint.responseDefinitions ?? [])
      .map((entry) => Number(entry.status.trim()))
      .filter((status) => Number.isInteger(status))
  );
}

function responseSchema(endpoint: EndpointConfig, status: number): unknown {
  return (endpoint.responseDefinitions ?? []).find(
    (entry) => Number(entry.status.trim()) === status
  )?.schema;
}

/**
 * Verifies one consumer against a provider version.
 *
 * The provider is described by endpoints, so this works equally against a spec
 * about to be imported and a project about to be deployed.
 */
export function verifyConsumerContract(input: {
  contract: ConsumerContract;
  provider: readonly EndpointConfig[];
}): ConsumerVerification {
  const byKey = new Map(input.provider.map((entry) => [operationKeyOf(entry), entry]));
  const violations: ConsumerViolation[] = [];
  const unverifiable: string[] = [];
  let verified = 0;

  const ordered = [...input.contract.expectations].sort((left, right) =>
    compareCodeUnits(left.operationKey, right.operationKey)
  );

  for (const expectation of ordered) {
    const endpoint = byKey.get(expectation.operationKey);
    if (!endpoint) {
      violations.push({
        kind: "operation-missing",
        consumerName: input.contract.consumerName,
        operationKey: expectation.operationKey,
        detail: `${expectation.operationKey} is not in this provider version.`,
        consumerImpact: `${input.contract.consumerName} calls it in ${expectation.observations} observed exchange(s).`,
      });
      continue;
    }

    const statuses = documentedStatuses(endpoint);
    if (statuses.size === 0) {
      unverifiable.push(expectation.operationKey);
    } else {
      for (const status of expectation.statuses) {
        if (statuses.has(status)) continue;
        violations.push({
          kind: "status-undocumented",
          consumerName: input.contract.consumerName,
          operationKey: expectation.operationKey,
          detail: `${status} is no longer documented on ${expectation.operationKey}.`,
          consumerImpact: `${input.contract.consumerName} has handling for ${status}.`,
        });
      }
    }

    // Only successful reads are checked. A path read from an error body is
    // often defensive and its absence is not proof of breakage.
    const successStatuses = expectation.statuses.filter(
      (status) => status >= 200 && status < 300
    );
    let checkedAnySchema = false;
    for (const status of successStatuses) {
      const schema = responseSchema(endpoint, status);
      if (schema === undefined) continue;
      checkedAnySchema = true;
      for (const path of expectation.readsPaths) {
        if (schemaHasPath(schema, path)) continue;
        violations.push({
          kind: "response-field-missing",
          consumerName: input.contract.consumerName,
          operationKey: expectation.operationKey,
          detail: `${expectation.operationKey} ${status} no longer documents "${path}".`,
          consumerImpact: `${input.contract.consumerName} reads it.`,
        });
      }
    }
    if (checkedAnySchema) verified += 1;
    else if (expectation.readsPaths.length > 0) unverifiable.push(expectation.operationKey);

    const sending = new Set(expectation.sendsParameters);
    for (const parameter of endpoint.parameterDefinitions ?? []) {
      if (!parameter.required) continue;
      const key = `${parameter.location}:${parameter.name}`;
      if (sending.has(key)) continue;
      violations.push({
        kind: "required-input-added",
        consumerName: input.contract.consumerName,
        operationKey: expectation.operationKey,
        detail: `${expectation.operationKey} now requires ${parameter.location} "${parameter.name}".`,
        consumerImpact: `${input.contract.consumerName} does not send it.`,
      });
    }
  }

  return {
    schemaVersion: 1,
    consumerName: input.contract.consumerName,
    violations,
    verified,
    unverifiable: [...new Set(unverifiable)].sort(compareCodeUnits),
    safeToDeploy: violations.length === 0,
  };
}

export type DeploymentDecision = {
  schemaVersion: 1;
  safeToDeploy: boolean;
  verifications: ConsumerVerification[];
  totalViolations: number;
  /** Consumers with no contract recorded — unknown, not safe. */
  consumersChecked: number;
};

/**
 * The deploy question across every recorded consumer.
 *
 * "Safe" means every recorded consumer verified clean. It says nothing about
 * consumers nobody recorded, which is why the count is reported beside the
 * verdict rather than folded into it.
 */
export function canDeployProvider(input: {
  contracts: readonly ConsumerContract[];
  provider: readonly EndpointConfig[];
}): DeploymentDecision {
  const verifications = [...input.contracts]
    .sort((left, right) => compareCodeUnits(left.consumerName, right.consumerName))
    .map((contract) => verifyConsumerContract({ contract, provider: input.provider }));
  const totalViolations = verifications.reduce(
    (total, entry) => total + entry.violations.length,
    0
  );
  return {
    schemaVersion: 1,
    safeToDeploy: totalViolations === 0,
    verifications,
    totalViolations,
    consumersChecked: verifications.length,
  };
}
