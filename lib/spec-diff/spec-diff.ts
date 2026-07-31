import type { EndpointConfig, EndpointParameterDefinition } from "@/lib/endpoints/types";
import { compareCodeUnits } from "@/lib/testing/deterministic-order";
import { pathTemplate } from "@/lib/testing/spec-quality";
import { diffSchemas } from "./schema-diff";
import type { SpecChange, SpecDiffReport } from "./types";

/**
 * Diff two versions of an API and classify every change by who it breaks.
 *
 * It works on `EndpointConfig`, which is what both an imported spec and a
 * committed project produce — so the same comparison serves "review this new
 * spec version before importing it" and "fail the build if this branch broke a
 * consumer".
 *
 * An operation missing a schema on either side is reported as **unchecked**
 * rather than clean. An empty breaking list from a spec that documents nothing
 * is not evidence of compatibility.
 */

export function operationKey(endpoint: EndpointConfig): string {
  return `${endpoint.method} ${pathTemplate(endpoint.url)}`;
}

function parametersOf(endpoint: EndpointConfig): EndpointParameterDefinition[] {
  return endpoint.parameterDefinitions ?? [];
}

function parameterKey(parameter: EndpointParameterDefinition): string {
  return `${parameter.location}:${parameter.name}`;
}

function schemaType(schema: unknown): string | undefined {
  if (schema === null || typeof schema !== "object" || Array.isArray(schema)) return undefined;
  const type = (schema as Record<string, unknown>).type;
  return typeof type === "string" ? type : undefined;
}


function change(
  endpoint: EndpointConfig,
  input: Omit<SpecChange, "operationKey" | "method" | "path">
): SpecChange {
  return {
    ...input,
    operationKey: operationKey(endpoint),
    method: endpoint.method,
    path: pathTemplate(endpoint.url),
  };
}

function diffParameters(
  before: EndpointConfig,
  after: EndpointConfig,
  changes: SpecChange[]
): void {
  const beforeByKey = new Map(parametersOf(before).map((entry) => [parameterKey(entry), entry]));
  const afterByKey = new Map(parametersOf(after).map((entry) => [parameterKey(entry), entry]));
  const keys = [...new Set([...beforeByKey.keys(), ...afterByKey.keys()])].sort(compareCodeUnits);

  for (const key of keys) {
    const from = beforeByKey.get(key);
    const to = afterByKey.get(key);

    if (!from && to) {
      changes.push(
        change(after, {
          kind: to.required ? "parameter-added-required" : "parameter-added-optional",
          // A new required input is one no existing caller sends.
          impact: to.required ? "breaking" : "additive",
          location: key,
          direction: "request",
          detail: to.required
            ? `New required ${to.location} parameter "${to.name}".`
            : `New optional ${to.location} parameter "${to.name}".`,
          after: to.name,
        })
      );
      continue;
    }

    if (from && !to) {
      changes.push(
        change(before, {
          kind: "parameter-removed",
          // A dropped input is normally ignored rather than rejected, so it
          // does not break a caller that keeps sending it.
          impact: "additive",
          location: key,
          direction: "request",
          detail: `${from.location} parameter "${from.name}" was removed.`,
          before: from.name,
        })
      );
      continue;
    }

    if (!from || !to) continue;

    if (!from.required && to.required) {
      changes.push(
        change(after, {
          kind: "parameter-now-required",
          impact: "breaking",
          location: key,
          direction: "request",
          detail: `"${to.name}" is now required.`,
        })
      );
    } else if (from.required && !to.required) {
      changes.push(
        change(after, {
          kind: "parameter-now-optional",
          impact: "additive",
          location: key,
          direction: "request",
          detail: `"${to.name}" is no longer required.`,
        })
      );
    }

    const fromType = schemaType(from.schema);
    const toType = schemaType(to.schema);
    if (fromType && toType && fromType !== toType) {
      changes.push(
        change(after, {
          kind: "parameter-type-changed",
          impact: "breaking",
          location: key,
          direction: "request",
          detail: `"${to.name}" changed from ${fromType} to ${toType}.`,
          before: fromType,
          after: toType,
        })
      );
    }
  }
}

function diffRequestBody(
  before: EndpointConfig,
  after: EndpointConfig,
  changes: SpecChange[]
): void {
  const from = before.requestBodyDefinition;
  const to = after.requestBodyDefinition;

  if (!from && to) {
    changes.push(
      change(after, {
        kind: "request-body-added",
        impact: to.required ? "breaking" : "additive",
        location: "requestBody",
        direction: "request",
        detail: to.required
          ? "A request body is now required."
          : "An optional request body was added.",
      })
    );
    return;
  }
  if (from && !to) {
    changes.push(
      change(before, {
        kind: "request-body-removed",
        impact: "additive",
        location: "requestBody",
        direction: "request",
        detail: "The request body is no longer documented.",
      })
    );
    return;
  }
  if (!from || !to) return;

  if (!from.required && to.required) {
    changes.push(
      change(after, {
        kind: "request-body-now-required",
        impact: "breaking",
        location: "requestBody",
        direction: "request",
        detail: "The request body is now required.",
      })
    );
  } else if (from.required && !to.required) {
    changes.push(
      change(after, {
        kind: "request-body-now-optional",
        impact: "additive",
        location: "requestBody",
        direction: "request",
        detail: "The request body is no longer required.",
      })
    );
  }

  for (const schemaChange of diffSchemas(from.schema, to.schema, "request", "requestBody")) {
    changes.push(change(after, { ...schemaChange, direction: "request" }));
  }
}

function diffResponses(
  before: EndpointConfig,
  after: EndpointConfig,
  changes: SpecChange[]
): void {
  const beforeByStatus = new Map(
    (before.responseDefinitions ?? []).map((entry) => [entry.status.trim(), entry])
  );
  const afterByStatus = new Map(
    (after.responseDefinitions ?? []).map((entry) => [entry.status.trim(), entry])
  );
  const statuses = [
    ...new Set([...beforeByStatus.keys(), ...afterByStatus.keys()]),
  ].sort(compareCodeUnits);

  for (const status of statuses) {
    const from = beforeByStatus.get(status);
    const to = afterByStatus.get(status);

    if (!from && to) {
      changes.push(
        change(after, {
          kind: "response-status-added",
          // A status callers have never seen is one they do not handle, but it
          // is not a promise withdrawn — additive with a visible entry.
          impact: "additive",
          location: `response.${status}`,
          direction: "response",
          detail: `New documented response ${status}.`,
          after: status,
        })
      );
      continue;
    }

    if (from && !to) {
      changes.push(
        change(before, {
          kind: "response-status-removed",
          impact: "breaking",
          location: `response.${status}`,
          direction: "response",
          detail: `Response ${status} is no longer documented.`,
          before: status,
        })
      );
      continue;
    }

    if (!from || !to) continue;

    if (from.contentType && to.contentType && from.contentType !== to.contentType) {
      changes.push(
        change(after, {
          kind: "response-content-type-changed",
          impact: "breaking",
          location: `response.${status}.contentType`,
          direction: "response",
          detail: `${status} changed from ${from.contentType} to ${to.contentType}.`,
          before: from.contentType,
          after: to.contentType,
        })
      );
    }

    for (const schemaChange of diffSchemas(
      from.schema,
      to.schema,
      "response",
      `response.${status}`
    )) {
      changes.push(change(after, { ...schemaChange, direction: "response" }));
    }
  }
}

/** True when neither side documents enough for a schema comparison to mean anything. */
function comparable(before: EndpointConfig, after: EndpointConfig): boolean {
  const documented = (endpoint: EndpointConfig) =>
    (endpoint.responseDefinitions ?? []).some((entry) => entry.schema !== undefined) ||
    endpoint.requestBodyDefinition?.schema !== undefined ||
    parametersOf(endpoint).length > 0;
  return documented(before) && documented(after);
}

export function diffApiVersions(input: {
  before: readonly EndpointConfig[];
  after: readonly EndpointConfig[];
}): SpecDiffReport {
  const beforeByKey = new Map(input.before.map((entry) => [operationKey(entry), entry]));
  const afterByKey = new Map(input.after.map((entry) => [operationKey(entry), entry]));
  const keys = [...new Set([...beforeByKey.keys(), ...afterByKey.keys()])].sort(compareCodeUnits);

  const changes: SpecChange[] = [];
  const unchecked: string[] = [];
  let compared = 0;

  for (const key of keys) {
    const from = beforeByKey.get(key);
    const to = afterByKey.get(key);

    if (from && !to) {
      changes.push(
        change(from, {
          kind: "operation-removed",
          impact: "breaking",
          location: "operation",
          detail: `${key} was removed.`,
          before: key,
        })
      );
      continue;
    }
    if (!from && to) {
      changes.push(
        change(to, {
          kind: "operation-added",
          impact: "additive",
          location: "operation",
          detail: `${key} was added.`,
          after: key,
        })
      );
      continue;
    }
    if (!from || !to) continue;

    compared += 1;
    if (!comparable(from, to)) unchecked.push(key);
    diffParameters(from, to, changes);
    diffRequestBody(from, to, changes);
    diffResponses(from, to, changes);
  }

  return {
    schemaVersion: 1,
    changes,
    breaking: changes.filter((entry) => entry.impact === "breaking").length,
    additive: changes.filter((entry) => entry.impact === "additive").length,
    neutral: changes.filter((entry) => entry.impact === "neutral").length,
    compared,
    unchecked,
  };
}

export function formatSpecDiff(report: SpecDiffReport): string {
  const lines = [
    "API contract diff",
    "",
    `  ${report.breaking} breaking · ${report.additive} additive · ${report.compared} operation(s) compared`,
  ];
  if (report.unchecked.length > 0) {
    lines.push(
      `  ${report.unchecked.length} operation(s) could not be compared for lack of documented schemas.`
    );
  }
  lines.push("");
  for (const entry of report.changes) {
    if (entry.impact === "neutral") continue;
    lines.push(
      `  ${entry.impact === "breaking" ? "BREAKING" : "additive"}  ${entry.operationKey}`,
      `            ${entry.location}: ${entry.detail}`
    );
  }
  return lines.join("\n");
}
