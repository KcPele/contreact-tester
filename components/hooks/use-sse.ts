"use client";

import { useEffect, useRef } from "react";
import { checkAuth, isLoggedIn } from "@/lib/stores/sync/is-logged-in";
import { getClientId } from "@/lib/stores/sync/client-id";
import { runWithRemoteApply } from "@/lib/stores/sync/remote-apply";
import { applyWorkspacePayload } from "@/lib/stores/sync/workspace-sync";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useActivityStore } from "@/lib/stores/activity-store";
import type { SavedContract } from "@/components/dashboard/types";
import type { EndpointConfig } from "@/lib/stores/endpoints-store";
import type { ActivityEntry } from "@/lib/stores/activity-store";
import { toast } from "sonner";

type SSEMessage = {
  event: string;
  data: unknown;
  timestamp: number;
  originId?: string;
};

/**
 * Subscribes to the team's server-sent event stream and applies incoming
 * changes to the local stores. All store writes happen inside
 * runWithRemoteApply so the sync subscriptions don't push the same change
 * straight back to the server (echo loop).
 */
export function useSSE() {
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backoffRef = useRef(1000);

  useEffect(() => {
    let source: EventSource | null = null;
    let disposed = false;

    function connect() {
      if (disposed) return;
      source = new EventSource(`/api/events?client=${getClientId()}`);

      source.onmessage = (event) => {
        try {
          const msg: SSEMessage = JSON.parse(event.data);
          // Server already filters own-origin messages; keep a client-side
          // check as well in case the stream was opened without an id.
          if (msg.originId && msg.originId === getClientId()) return;
          runWithRemoteApply(() => handleMessage(msg));
          backoffRef.current = 1000;
        } catch {
          // ignore malformed frames
        }
      };

      source.onerror = () => {
        source?.close();
        // A 401 (signed out) would otherwise retry forever.
        if (disposed || !isLoggedIn()) return;
        const delay = Math.min(backoffRef.current, 30_000);
        backoffRef.current = Math.min(backoffRef.current * 2, 30_000);
        reconnectRef.current = setTimeout(connect, delay);
      };
    }

    // The session check is async — connecting before it resolves would read
    // a stale "not logged in" and never open the stream.
    checkAuth().then(({ loggedIn }) => {
      if (loggedIn) connect();
    });

    return () => {
      disposed = true;
      source?.close();
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
    };
  }, []);
}

function handleMessage(msg: SSEMessage) {
  const { event, data } = msg;
  const d = (data ?? {}) as Record<string, unknown>;

  switch (event) {
    case "contract:created":
    case "contract:updated": {
      const contract = d as unknown as SavedContract;
      if (!contract.id) return;
      useContractsStore.setState((s) => {
        const exists = s.contracts.some((c) => c.id === contract.id);
        return exists
          ? { contracts: s.contracts.map((c) => (c.id === contract.id ? { ...c, ...contract } : c)) }
          : { contracts: [...s.contracts, contract] };
      });
      break;
    }
    case "contract:deleted": {
      useContractsStore.setState((s) => ({
        contracts: s.contracts.filter((c) => c.id !== d.id),
      }));
      break;
    }
    case "endpoint:created":
    case "endpoint:updated": {
      const endpoint = d as unknown as EndpointConfig;
      if (!endpoint.id) return;
      useEndpointsStore.setState((s) => {
        const exists = s.endpoints.some((e) => e.id === endpoint.id);
        return exists
          ? { endpoints: s.endpoints.map((e) => (e.id === endpoint.id ? { ...e, ...endpoint } : e)) }
          : { endpoints: [...s.endpoints, endpoint] };
      });
      break;
    }
    case "endpoint:deleted": {
      useEndpointsStore.setState((s) => ({
        endpoints: s.endpoints.filter((e) => e.id !== d.id),
      }));
      break;
    }
    case "activity:added": {
      const entry = d as unknown as ActivityEntry;
      if (!entry.id) return;
      useActivityStore.setState((s) =>
        s.entries.some((e) => e.id === entry.id)
          ? s
          : { entries: [entry, ...s.entries].slice(0, 300) }
      );
      break;
    }
    case "workspace:updated": {
      // Same strict validation as initial hydration — a malformed payload
      // must not poison the auth/bindings stores.
      applyWorkspacePayload(d);
      break;
    }
    case "user:joined": {
      const name = typeof d.name === "string" ? d.name : "A new member";
      toast.success(`${name} joined the team`);
      break;
    }
    case "user:removed": {
      const name = typeof d.name === "string" ? d.name : "A team member";
      toast.info(`${name} was removed from the team`);
      break;
    }
  }
}
