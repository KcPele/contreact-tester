import { getPath } from "@/lib/utils";
import {
  useBindingsStore,
  parseBodyTargetKey,
  type BindingSource,
} from "@/lib/stores/bindings-store";
import { useContractResultsStore } from "@/lib/stores/contract-results-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";

/** Read the current value a binding source points at (undefined if absent). */
export function resolveSource(source: BindingSource): unknown {
  if (source.kind === "endpoint") {
    const response = useEndpointsStore.getState().responses[source.sourceId];
    if (!response?.ok) return undefined;
    return getPath(response.data, source.path);
  }
  const result = useContractResultsStore.getState().results[source.sourceId];
  if (!result) return undefined;
  return source.path === "" ? result.data : getPath(result.data, source.path);
}

export function stringifyBoundValue(value: unknown): string {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "object" && value !== null) return JSON.stringify(value);
  return String(value);
}

/**
 * A source produced fresh data — push it into every bound contract input and
 * endpoint body field.
 */
export function applySource(
  kind: BindingSource["kind"],
  sourceId: string
): void {
  const { bindings, setValue } = useBindingsStore.getState();
  const { setBodyValue } = useEndpointsStore.getState();

  for (const [targetKey, source] of Object.entries(bindings)) {
    if (source.kind !== kind || source.sourceId !== sourceId) continue;
    const value = resolveSource(source);
    if (value === undefined || value === null) continue;

    const bodyTarget = parseBodyTargetKey(targetKey);
    if (bodyTarget) {
      setBodyValue(
        bodyTarget.endpointId,
        bodyTarget.jsonPath,
        stringifyBoundValue(value)
      );
    } else {
      setValue(targetKey, stringifyBoundValue(value));
    }
  }
}
