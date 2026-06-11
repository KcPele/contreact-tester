"use client";

import { useBindingsStore } from "@/lib/stores/bindings-store";
import { useContractResultsStore } from "@/lib/stores/contract-results-store";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";

/**
 * Binding metadata for a drop target: human label + staleness across both
 * source kinds. A binding is stale until its source produced data this
 * session.
 */
export function useBindingMeta(targetKey: string) {
  const binding = useBindingsStore((s) => s.bindings[targetKey]);
  const clearBinding = useBindingsStore((s) => s.clearBinding);

  const endpointName = useEndpointsStore((s) =>
    binding?.kind === "endpoint"
      ? s.endpoints.find((e) => e.id === binding.sourceId)?.name
      : undefined
  );
  const hasEndpointData = useEndpointsStore((s) =>
    binding?.kind === "endpoint"
      ? s.responses[binding.sourceId] !== undefined
      : false
  );
  const contractLabel = useContractsStore((s) => {
    if (binding?.kind !== "contract") return undefined;
    const [contractId, signature] = splitResultKey(binding.sourceId);
    const name = s.contracts.find((c) => c.id === contractId)?.name;
    const fnName = signature.split("(")[0];
    return name ? `${name}.${fnName}` : fnName;
  });
  const hasContractData = useContractResultsStore((s) =>
    binding?.kind === "contract"
      ? s.results[binding.sourceId] !== undefined
      : false
  );

  if (!binding) {
    return { binding: undefined, label: "", isStale: false, clear: () => {} };
  }

  const sourceLabel =
    binding.kind === "endpoint"
      ? (endpointName ?? "endpoint")
      : (contractLabel ?? "contract");
  const label = binding.path ? `${sourceLabel}: ${binding.path}` : sourceLabel;
  const isStale =
    binding.kind === "endpoint" ? !hasEndpointData : !hasContractData;

  return {
    binding,
    label,
    isStale,
    clear: () => clearBinding(targetKey),
  };
}

function splitResultKey(sourceId: string): [string, string] {
  const sep = sourceId.indexOf(":");
  return sep === -1
    ? [sourceId, ""]
    : [sourceId.slice(0, sep), sourceId.slice(sep + 1)];
}
