import { stableHash } from "@/lib/swagger/hash";
import { compareCodeUnits } from "@/lib/testing/deterministic-order";
import { isCredentialHeaderName, isCredentialQueryName } from "@/lib/testing/credential-policy";
import type { ConsumerContract, ConsumerExpectation } from "./consumer-contract";

/**
 * Real traffic, recorded as shape rather than content.
 *
 * The proxy already sees every request, which makes it the cheapest possible
 * source of truth about how an API is actually used. The expensive mistake
 * would be storing what it saw: real traffic carries tokens, personal data, and
 * customer records, and a testing tool that quietly accumulates those becomes a
 * liability rather than an asset.
 *
 * So only **paths and types** are kept. `user.email` is recorded as a string
 * field that exists; its value never is.
 */

export type RecordedExchange = {
  method: string;
  /** Path with concrete ids already templated back to `{id}` where possible. */
  path: string;
  status: number;
  /** `location:name` for each input the caller sent. */
  parameters: string[];
  requestBodyPaths: string[];
  responseBodyPaths: string[];
  durationMs: number;
  observedAt: string;
};

export type TrafficSample = {
  id: string;
  operationKey: string;
  method: string;
  path: string;
  statuses: number[];
  parameters: string[];
  requestBodyPaths: string[];
  responseBodyPaths: string[];
  observations: number;
  firstSeenAt: string;
  lastSeenAt: string;
};

const MAX_PATHS = 200;
const MAX_DEPTH = 6;

/**
 * Field paths, with array indices collapsed to `0`.
 *
 * A list of fifty items describes one shape, not fifty. Collapsing makes the
 * record stable and keeps a long response from filling the store.
 */
export function shapePaths(value: unknown, prefix = "", depth = 0): string[] {
  if (depth > MAX_DEPTH) return [];
  if (Array.isArray(value)) {
    return value.length === 0
      ? [prefix].filter(Boolean)
      : shapePaths(value[0], prefix.length === 0 ? "0" : `${prefix}.0`, depth + 1);
  }
  if (value === null || typeof value !== "object") {
    return prefix.length === 0 ? [] : [prefix];
  }
  const entries = Object.keys(value as Record<string, unknown>).sort(compareCodeUnits);
  if (entries.length === 0) return prefix.length === 0 ? [] : [prefix];
  return entries
    .flatMap((key) =>
      shapePaths(
        (value as Record<string, unknown>)[key],
        prefix.length === 0 ? key : `${prefix}.${key}`,
        depth + 1
      )
    )
    .slice(0, MAX_PATHS);
}

/**
 * Replaces concrete identifiers with `{id}` so `/posts/42` and `/posts/43`
 * record as one operation rather than two hundred.
 */
export function templatePath(path: string): string {
  return path
    .split("/")
    .map((segment) => {
      if (segment.length === 0) return segment;
      if (/^\d+$/.test(segment)) return "{id}";
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segment)) {
        return "{id}";
      }
      if (/^0x[a-fA-F0-9]{40}$/.test(segment)) return "{address}";
      return segment;
    })
    .join("/");
}

/** Credential-bearing inputs are never recorded, not even by name. */
function safeParameters(parameters: readonly string[]): string[] {
  return parameters
    .filter((entry) => {
      const [location, name = ""] = entry.split(":");
      if (location === "header") return !isCredentialHeaderName(name.toLowerCase());
      if (location === "query") return !isCredentialQueryName(name.toLowerCase());
      return location !== "cookie";
    })
    .sort(compareCodeUnits);
}

export function mergeExchanges(
  existing: readonly TrafficSample[],
  exchange: RecordedExchange
): TrafficSample[] {
  const path = templatePath(exchange.path);
  const operationKey = `${exchange.method} ${path}`;
  const id = `traffic-${stableHash(operationKey)}`;
  const current = existing.find((entry) => entry.id === id);

  const merged: TrafficSample = current
    ? {
        ...current,
        statuses: [...new Set([...current.statuses, exchange.status])].sort((a, b) => a - b),
        parameters: [
          ...new Set([...current.parameters, ...safeParameters(exchange.parameters)]),
        ].sort(compareCodeUnits),
        requestBodyPaths: [
          ...new Set([...current.requestBodyPaths, ...exchange.requestBodyPaths]),
        ].sort(compareCodeUnits),
        responseBodyPaths: [
          ...new Set([...current.responseBodyPaths, ...exchange.responseBodyPaths]),
        ].sort(compareCodeUnits),
        observations: current.observations + 1,
        lastSeenAt: exchange.observedAt,
      }
    : {
        id,
        operationKey,
        method: exchange.method,
        path,
        statuses: [exchange.status],
        parameters: safeParameters(exchange.parameters),
        requestBodyPaths: [...exchange.requestBodyPaths].sort(compareCodeUnits),
        responseBodyPaths: [...exchange.responseBodyPaths].sort(compareCodeUnits),
        observations: 1,
        firstSeenAt: exchange.observedAt,
        lastSeenAt: exchange.observedAt,
      };

  return [merged, ...existing.filter((entry) => entry.id !== id)].sort((left, right) =>
    compareCodeUnits(left.operationKey, right.operationKey)
  );
}

/**
 * Turns recorded traffic into a consumer contract.
 *
 * Response paths become "reads", which is a deliberate over-approximation: the
 * proxy sees what a consumer *received*, not what it looked at. It is stated
 * plainly in the UI so the contract is reviewed rather than trusted, and a
 * minimum observation count keeps one-off calls out of it.
 */
export function contractFromTraffic(input: {
  samples: readonly TrafficSample[];
  consumerName: string;
  providerBackendId: string;
  minimumObservations?: number;
  now: string;
}): ConsumerContract {
  const minimum = input.minimumObservations ?? 1;
  const expectations: ConsumerExpectation[] = input.samples
    .filter((sample) => sample.observations >= minimum)
    .map((sample) => ({
      id: `expectation-${stableHash(`${input.consumerName}:${sample.operationKey}`)}`,
      operationKey: sample.operationKey,
      statuses: [...sample.statuses],
      readsPaths: [...sample.responseBodyPaths],
      sendsParameters: [...sample.parameters],
      sendsBodyPaths: [...sample.requestBodyPaths],
      observations: sample.observations,
      lastSeenAt: sample.lastSeenAt,
    }));

  return {
    id: `consumer-${stableHash(`${input.providerBackendId}:${input.consumerName}`)}`,
    consumerName: input.consumerName,
    providerBackendId: input.providerBackendId,
    version: "1.0.0",
    createdAt: input.now,
    updatedAt: input.now,
    expectations,
  };
}
