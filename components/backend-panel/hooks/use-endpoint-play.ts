"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAccount, useChainId } from "wagmi";
import { proxyFetch } from "@/lib/proxy-client";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useBindingsStore } from "@/lib/stores/bindings-store";
import {
  useEndpointsStore,
  type EndpointConfig,
} from "@/lib/stores/endpoints-store";
import {
  applySource,
  resolveSource,
  stringifyBoundValue,
} from "@/lib/bindings/sources";
import { logActivity } from "@/lib/stores/activity-store";
import { setBodyPath } from "@/lib/json-tree";
import { parseJsonLossless, stringifyJsonLossless } from "@/lib/json";
import { materializeEndpointRequest } from "@/lib/endpoints/request";
import {
  substituteJsonValues,
  type PlaceholderContext,
} from "@/lib/placeholders";

const BODY_PREFIX = (id: string) => `body:${id}:`;

/**
 * Placeholders usable in endpoint bodies: {{wallet}} {{chainId}}
 * {{fingerprint}} {{token}} and {{stepN.<path>}} — the endpoint's backend
 * profile's active auth flow, step N response. Substituted at send time;
 * the saved body keeps the template so every Play re-resolves.
 */
function buildEndpointContext(
  wallet: string | undefined,
  chainId: number,
  profileId: string
): PlaceholderContext {
  const auth = useAuthStore.getState();
  const profile = auth.profiles[profileId] ?? auth.profiles[auth.defaultProfileId];
  const scalars: Record<string, string | number> = {
    chainId,
    fingerprint: auth.fingerprint,
  };
  if (wallet) scalars.wallet = wallet;
  if (profile.token) scalars.token = profile.token;
  return {
    scalars,
    stepResponses: profile.flows[profile.authType].steps.map(
      (step) => auth.stepResponses[step.id]
    ),
  };
}

export function useEndpointPlay(endpoint: EndpointConfig) {
  const setResponse = useEndpointsStore((s) => s.setResponse);
  const updateEndpoint = useEndpointsStore((s) => s.updateEndpoint);
  const { address } = useAccount();
  const chainId = useChainId();
  const profileId = useAuthStore(
    (s) => endpoint.backendId ?? s.defaultProfileId
  );

  const mutation = useMutation({
    mutationFn: async () => {
      const ctx = buildEndpointContext(address, chainId, profileId);
      const request = materializeEndpointRequest(endpoint, ctx);
      // Refresh body fields bound to contract results / other responses
      // before sending, so the request always carries the latest values.
      let body = endpoint.body;
      if (request.bodyAllowed && body.trim()) {
        const { bindings } = useBindingsStore.getState();
        const prefix = BODY_PREFIX(endpoint.id);
        for (const [targetKey, source] of Object.entries(bindings)) {
          if (!targetKey.startsWith(prefix)) continue;
          const value = resolveSource(source);
          if (value === undefined || value === null) continue;
          const jsonPath = targetKey.slice(prefix.length);
          try {
            body = setBodyPath(body, jsonPath, stringifyBoundValue(value));
          } catch {
            // path no longer exists in the body — skip
          }
        }
        if (body !== endpoint.body) {
          updateEndpoint(endpoint.id, { ...endpoint, body });
        }
        // Substitute {{placeholders}} at send time only — the saved body
        // keeps the template so the next Play re-resolves fresh values.
        try {
          body = stringifyJsonLossless(
            substituteJsonValues(parseJsonLossless(body), ctx)
          );
        } catch {
          throw new Error("Request body is not valid JSON.");
        }
      }

      const started = performance.now();
      const result = await proxyFetch({
        url: request.url,
        method: endpoint.method,
        body: request.bodyAllowed ? body || undefined : undefined,
        headers: request.headers,
        profileId,
      });
      return { result, durationMs: Math.round(performance.now() - started) };
    },
    onSuccess: ({ result, durationMs }) => {
      if ("error" in result) {
        setResponse(endpoint.id, {
          ok: false,
          status: 0,
          data: result.error,
          at: Date.now(),
        });
        logActivity({
          kind: "play",
          label: endpoint.name,
          detail: result.error,
          ok: false,
          durationMs,
        });
        toast.error(result.error);
        return;
      }
      setResponse(endpoint.id, { ...result, at: Date.now() });
      logActivity({
        kind: "play",
        label: `${endpoint.method} ${endpoint.name}`,
        detail: { status: result.status, data: result.data },
        ok: result.ok,
        durationMs,
      });
      if (result.ok) {
        applySource("endpoint", endpoint.id);
        toast.success(`${endpoint.name} — ${result.status}`);
      } else {
        toast.error(`${endpoint.name} responded ${result.status}`);
      }
    },
    onError: (error) => toast.error(error.message),
  });

  return { play: mutation.mutate, isPlaying: mutation.isPending };
}
