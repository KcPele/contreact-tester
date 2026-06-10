"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { proxyFetch } from "@/lib/proxy-client";
import { useBindingsStore } from "@/lib/stores/bindings-store";
import {
  useEndpointsStore,
  type EndpointConfig,
} from "@/lib/stores/endpoints-store";
import { getPath } from "@/lib/utils";

export function useEndpointPlay(endpoint: EndpointConfig) {
  const setResponse = useEndpointsStore((s) => s.setResponse);
  const applyEndpointResponse = useBindingsStore(
    (s) => s.applyEndpointResponse
  );

  const mutation = useMutation({
    mutationFn: async () => {
      let body: unknown;
      if (endpoint.method !== "GET" && endpoint.body.trim()) {
        try {
          body = JSON.parse(endpoint.body);
        } catch {
          throw new Error("Request body is not valid JSON.");
        }
      }
      return proxyFetch({ url: endpoint.url, method: endpoint.method, body });
    },
    onSuccess: (result) => {
      if ("error" in result) {
        setResponse(endpoint.id, {
          ok: false,
          status: 0,
          data: result.error,
          at: Date.now(),
        });
        toast.error(result.error);
        return;
      }
      setResponse(endpoint.id, { ...result, at: Date.now() });
      if (result.ok) {
        // Refresh every input bound to this endpoint with the fresh values.
        applyEndpointResponse(endpoint.id, (path) =>
          getPath(result.data, path)
        );
        toast.success(`${endpoint.name} — ${result.status}`);
      } else {
        toast.error(`${endpoint.name} responded ${result.status}`);
      }
    },
    onError: (error) => toast.error(error.message),
  });

  return { play: mutation.mutate, isPlaying: mutation.isPending };
}
