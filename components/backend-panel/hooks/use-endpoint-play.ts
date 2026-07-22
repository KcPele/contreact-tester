"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAccount, useChainId } from "wagmi";
import { proxyFetch } from "@/lib/proxy-client";
import { useAuthStore } from "@/lib/stores/auth-store";
import {
  useEndpointsStore,
  type EndpointConfig,
} from "@/lib/stores/endpoints-store";
import { applySource } from "@/lib/bindings/sources";
import { logActivity } from "@/lib/stores/activity-store";
import {
  buildEndpointContext,
  prepareEndpointExecution,
} from "@/lib/endpoints/execution";

/**
 * Placeholders usable in endpoint bodies: {{wallet}} {{chainId}}
 * {{fingerprint}} {{token}} and {{stepN.<path>}} — the endpoint's backend
 * profile's active auth flow, step N response. Substituted at send time;
 * the saved body keeps the template so every Play re-resolves.
 */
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
      const request = prepareEndpointExecution(endpoint, ctx);
      if (request.boundBodyTemplate !== endpoint.body) {
        updateEndpoint(endpoint.id, {
          ...endpoint,
          body: request.boundBodyTemplate,
        });
      }

      const started = performance.now();
      const result = await proxyFetch({
        url: request.url,
        method: endpoint.method,
        body: request.body,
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
