import type { EndpointConfig } from "@/lib/endpoints/types";
import { endpointBaselineHash, type ImportPlan } from "./plan";

export type SpecRefreshSummary = {
  /** Operations that are new in the spec. */
  added: string[];
  /** Imported, untouched endpoints whose definition changed upstream. */
  changed: string[];
  /** Imported endpoints identical to the spec. */
  unchanged: string[];
  /** Endpoints edited locally or clashing with manual ones — kept as-is unless chosen. */
  conflicts: string[];
  /** Previously imported endpoints the spec no longer describes. */
  removed: EndpointConfig[];
};

const label = (method: string, path: string) => `${method} ${path}`;

/**
 * What a re-fetch of a spec would do to a backend's endpoints.
 *
 * The import plan already decides create/update/conflict; this splits
 * "update" into real changes versus no-ops and finds endpoints that
 * disappeared upstream, so a refresh can say "3 changed, 1 removed"
 * instead of "re-importing 40 endpoints".
 */
export function summarizeSpecRefresh(
  plan: ImportPlan,
  existing: readonly EndpointConfig[],
  defaultProfileId?: string
): SpecRefreshSummary {
  const byId = new Map(existing.map((endpoint) => [endpoint.id, endpoint]));
  const summary: SpecRefreshSummary = { added: [], changed: [], unchanged: [], conflicts: [], removed: [] };

  for (const action of plan.actions) {
    const name = label(action.operation.method, action.operation.path);
    if (action.kind === "create") summary.added.push(name);
    else if (action.kind === "conflict") summary.conflicts.push(name);
    else {
      const current = action.existingId ? byId.get(action.existingId) : undefined;
      const same = current !== undefined && endpointBaselineHash(current) === endpointBaselineHash(action.endpoint);
      (same ? summary.unchanged : summary.changed).push(name);
    }
  }

  const keys = new Set(plan.actions.map((action) => action.key));
  summary.removed = existing.filter(
    (endpoint) =>
      (endpoint.backendId ?? defaultProfileId) === plan.profileId &&
      endpoint.importMeta?.sourceId === plan.source.sourceId &&
      !keys.has(endpoint.importMeta.operationKey)
  );
  return summary;
}
