import { resolveSource, stringifyBoundValue } from "@/lib/bindings/sources";
import { setBodyPath } from "@/lib/json-tree";
import { parseJsonLossless, stringifyJsonLossless } from "@/lib/json";
import {
  substituteJsonValues,
  type PlaceholderContext,
} from "@/lib/placeholders";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useBindingsStore } from "@/lib/stores/bindings-store";
import { materializeEndpointRequest } from "./request";
import type { EndpointConfig } from "./types";

const BODY_PREFIX = (id: string) => `body:${id}:`;

export function buildEndpointContext(
  wallet: string | undefined,
  chainId: number,
  profileId: string,
  options: { includeToken?: boolean } = {}
): PlaceholderContext {
  const auth = useAuthStore.getState();
  const profile = auth.profiles[profileId] ?? auth.profiles[auth.defaultProfileId];
  const scalars: Record<string, string | number> = {
    chainId,
    fingerprint: auth.fingerprint,
  };
  if (wallet) scalars.wallet = wallet;
  if (options.includeToken !== false && profile.token) {
    scalars.token = profile.token;
  }
  return {
    scalars,
    stepResponses: profile.flows[profile.authType].steps.map(
      (step) => auth.stepResponses[step.id]
    ),
  };
}

function resolveBodyTemplate(endpoint: EndpointConfig): string {
  let body = endpoint.body;
  const { bindings } = useBindingsStore.getState();
  const prefix = BODY_PREFIX(endpoint.id);
  for (const [targetKey, source] of Object.entries(bindings)) {
    if (!targetKey.startsWith(prefix)) continue;
    const value = resolveSource(source);
    if (value === undefined || value === null) continue;
    try {
      body = setBodyPath(
        body,
        targetKey.slice(prefix.length),
        stringifyBoundValue(value)
      );
    } catch {
      // A stale binding is ignored; editing the body may have removed its path.
    }
  }
  return body;
}

export function prepareEndpointExecution(
  endpoint: EndpointConfig,
  context: PlaceholderContext
) {
  const request = materializeEndpointRequest(endpoint, context);
  if (!request.bodyAllowed || !endpoint.body.trim()) {
    return { ...request, body: undefined, boundBodyTemplate: endpoint.body };
  }

  const boundBodyTemplate = resolveBodyTemplate(endpoint);
  try {
    const body = stringifyJsonLossless(
      substituteJsonValues(parseJsonLossless(boundBodyTemplate), context)
    );
    return { ...request, body, boundBodyTemplate };
  } catch {
    throw new Error("Request body is not valid JSON.");
  }
}
