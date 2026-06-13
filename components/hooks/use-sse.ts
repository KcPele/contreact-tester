"use client";

import { useEffect, useRef } from "react";
import { checkAuth, isLoggedIn } from "@/lib/stores/sync/is-logged-in";
import { getClientId } from "@/lib/stores/sync/client-id";
import { runWithRemoteApply } from "@/lib/stores/sync/remote-apply";
import { applyWorkspacePayload } from "@/lib/stores/sync/workspace-sync";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useActivityStore } from "@/lib/stores/activity-store";
import {
  useLiveSessionStore,
  type LiveSession,
  type PresenceMember,
} from "@/lib/stores/live-session-store";
import {
  applyRemotePatch,
  applyRemoteSnapshot,
  sendSnapshotTo,
  startMirroring,
} from "@/lib/live/mirror";
import {
  enterSession,
  exitSession,
  respondToPending,
} from "@/lib/live/session-actions";
import type { SavedContract } from "@/components/dashboard/types";
import type { EndpointConfig } from "@/lib/stores/endpoints-store";
import type { ActivityEntry } from "@/lib/stores/activity-store";
import type { ChannelPatch } from "@/lib/live/channels";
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
    case "connected": {
      const live = useLiveSessionStore.getState();
      if (typeof d.userId === "string") live.setMyUserId(d.userId);
      if (Array.isArray(d.members)) {
        live.setRoster(d.members as PresenceMember[]);
      }
      // Refresh mid-session: the room survived server-side, my state is
      // still local — resume mirroring without a new snapshot.
      const session = d.session as LiveSession | null;
      if (session) {
        live.setSession(session);
        startMirroring();
      }
      break;
    }
    case "presence:update": {
      if (Array.isArray(d.members)) {
        useLiveSessionStore.getState().setRoster(d.members as PresenceMember[]);
      }
      break;
    }
    case "session:invite": {
      const from = d.from as { name?: string } | undefined;
      const pendingId = d.pendingId as string;
      toast(`${from?.name ?? "A teammate"} invited you to a live session`, {
        duration: 30_000,
        action: {
          label: "Join",
          onClick: () => respondToPending(pendingId, true),
        },
        cancel: {
          label: "Decline",
          onClick: () => respondToPending(pendingId, false),
        },
      });
      break;
    }
    case "session:join-request": {
      const from = d.from as { name?: string } | undefined;
      const pendingId = d.pendingId as string;
      toast(`${from?.name ?? "A teammate"} wants to join your session`, {
        duration: 30_000,
        action: {
          label: "Accept",
          onClick: () => respondToPending(pendingId, true),
        },
        cancel: {
          label: "Decline",
          onClick: () => respondToPending(pendingId, false),
        },
      });
      break;
    }
    case "session:declined": {
      const by = d.by as { name?: string } | undefined;
      toast.info(`${by?.name ?? "They"} declined`);
      break;
    }
    case "session:member-joined": {
      const session = d.session as LiveSession;
      const member = d.member as { userId?: string; name?: string };
      const me = useLiveSessionStore.getState().myUserId;
      // Everyone in the room (including the joiner and the actor's own other
      // tabs) lands here and converges through the same path.
      enterSession(session, { snapshotFirst: member?.userId === me });
      if (member?.userId !== me) {
        toast.info(`${member?.name ?? "A teammate"} joined the session`);
      }
      break;
    }
    case "session:snapshot-request": {
      if (typeof d.forUserId === "string") sendSnapshotTo(d.forUserId);
      break;
    }
    case "session:snapshot": {
      applyRemoteSnapshot(d.state);
      break;
    }
    case "session:event": {
      if (typeof d.channel === "string") {
        applyRemotePatch(d.channel, d.data as ChannelPatch);
      }
      break;
    }
    case "session:member-left": {
      const session = d.session as LiveSession | undefined;
      const live = useLiveSessionStore.getState();
      if (session && live.session?.id === session.id) {
        live.setSession(session);
        if (typeof d.name === "string") {
          toast.info(`${d.name} left the session`);
        }
      }
      break;
    }
    case "session:removed": {
      const by = d.by as { name?: string } | undefined;
      exitSession("removed", by?.name);
      break;
    }
    case "session:ended": {
      const endedBy = d.endedBy as { userId?: string; name?: string } | undefined;
      const me = useLiveSessionStore.getState().myUserId;
      exitSession("ended", endedBy?.userId === me ? undefined : endedBy?.name);
      break;
    }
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
