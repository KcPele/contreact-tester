"use client";

import { toast } from "sonner";
import { syncHeaders } from "@/lib/stores/sync/client-id";
import { useLiveSessionStore, type LiveSession } from "@/lib/stores/live-session-store";
import {
  startMirroring,
  stopMirroring,
  savePreJoinSnapshot,
} from "./mirror";

async function post(payload: Record<string, unknown>) {
  const res = await fetch("/api/sessions", {
    method: "POST",
    headers: syncHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({ ok: false, error: "Network error" }));
  if (!data.ok) throw new Error(data.error ?? "Request failed");
  return data.data;
}

/** Start mirroring as a session participant (idempotent). */
export function enterSession(session: LiveSession, opts?: { snapshotFirst?: boolean }) {
  const store = useLiveSessionStore.getState();
  const alreadyIn = store.session?.id === session.id;
  store.setSession(session);
  if (!alreadyIn) {
    if (opts?.snapshotFirst) savePreJoinSnapshot();
    startMirroring();
  }
}

/** Stop mirroring and raise the Keep-or-Clear dialog. */
export function exitSession(reason: "left" | "removed" | "ended", byName?: string) {
  stopMirroring();
  const store = useLiveSessionStore.getState();
  if (!store.session) return;
  store.setSession(null);
  store.setExited({ reason, byName });
}

export async function inviteMember(userId: string, name: string) {
  try {
    const data = await post({ action: "invite", toUserId: userId });
    // Inviting may have just created my room — snapshot so Clear can undo
    // everything the session produces.
    enterSession(data.session, { snapshotFirst: true });
    toast.success(`Invite sent to ${name}`);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "Invite failed");
  }
}

export async function requestJoin(userId: string, name: string) {
  try {
    await post({ action: "request", toUserId: userId });
    toast.success(`Asked ${name} to join their session`);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "Request failed");
  }
}

export async function respondToPending(pendingId: string, accept: boolean) {
  try {
    const data = await post({ action: "respond", pendingId, accept });
    if (accept && data.session) {
      // I'm the joiner (invite case): the member-joined event also fires, but
      // entering here makes the UI immediate. enterSession is idempotent.
      enterSession(data.session, { snapshotFirst: true });
    }
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "Could not respond");
  }
}

export async function leaveSession() {
  try {
    await post({ action: "leave" });
  } catch {
    // even if the POST fails, exit locally — the room will prune on restart
  }
  exitSession("left");
}

export async function kickMember(userId: string, name: string) {
  try {
    await post({ action: "kick", userId });
    toast.success(`${name} removed from the session`);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "Remove failed");
  }
}
