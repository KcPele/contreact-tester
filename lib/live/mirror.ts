"use client";

import { runWithRemoteApply, isApplyingRemote } from "@/lib/stores/sync/remote-apply";
import { syncHeaders } from "@/lib/stores/sync/client-id";
import {
  CHANNELS,
  channelByName,
  collectSnapshot,
  applySnapshot,
  applyPatch,
  type Channel,
  type ChannelPatch,
  type MirrorSnapshot,
} from "./channels";

const SNAPSHOT_KEY = "ct-live-snapshot";
const SEND_THROTTLE_MS = 250;

/** Contract results carry BigInt — serialize as digit strings end-to-end. */
function jsonSafe(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    typeof v === "bigint" ? v.toString() : v
  );
}

async function postAction(payload: Record<string, unknown>) {
  try {
    await fetch("/api/sessions", {
      method: "POST",
      headers: syncHeaders(),
      body: jsonSafe(payload),
    });
  } catch {
    // fire-and-forget — a dropped patch self-heals on the next change
  }
}

type PendingPatch = {
  records: Record<string, { set: Record<string, unknown>; removed: Set<string> }>;
  scalars: Record<string, unknown>;
  timer: ReturnType<typeof setTimeout> | null;
};

let unsubscribers: (() => void)[] = [];
const pendingByChannel = new Map<string, PendingPatch>();
let mirroring = false;

function pendingFor(name: string): PendingPatch {
  let p = pendingByChannel.get(name);
  if (!p) {
    p = { records: {}, scalars: {}, timer: null };
    pendingByChannel.set(name, p);
  }
  return p;
}

function flush(channel: Channel) {
  const pending = pendingByChannel.get(channel.name);
  if (!pending) return;
  pending.timer = null;

  const records: ChannelPatch["records"] = {};
  let hasChanges = false;
  for (const [key, change] of Object.entries(pending.records)) {
    if (Object.keys(change.set).length === 0 && change.removed.size === 0) continue;
    records[key] = { set: change.set, removed: [...change.removed] };
    hasChanges = true;
  }
  const scalars = { ...pending.scalars };
  if (Object.keys(scalars).length > 0) hasChanges = true;

  pending.records = {};
  pending.scalars = {};
  if (!hasChanges) return;

  postAction({
    action: "event",
    channel: channel.name,
    data: { records, scalars } satisfies ChannelPatch,
  });
}

/**
 * Watch one channel's store: diff the mirrored slice on every change, queue
 * only the changed/removed keys, and flush throttled. Changes applied FROM
 * the session (remote-apply guard) are skipped — that's the echo break.
 */
function watchChannel(channel: Channel): () => void {
  const prev: Record<string, unknown> = {};
  const state = channel.store.getState();
  for (const key of [...channel.recordKeys, ...channel.scalarKeys]) {
    prev[key] = state[key];
  }

  return channel.store.subscribe(() => {
    if (!mirroring) return;
    const next = channel.store.getState();
    const skip = isApplyingRemote();
    const pending = pendingFor(channel.name);
    let queued = false;

    for (const key of channel.recordKeys) {
      const prevRec = (prev[key] ?? {}) as Record<string, unknown>;
      const nextRec = (next[key] ?? {}) as Record<string, unknown>;
      if (prevRec === nextRec) continue;
      prev[key] = nextRec;
      if (skip) continue;

      const change = (pending.records[key] ??= { set: {}, removed: new Set() });
      for (const [k, v] of Object.entries(nextRec)) {
        if (prevRec[k] !== v) {
          change.set[k] = v;
          change.removed.delete(k);
          queued = true;
        }
      }
      for (const k of Object.keys(prevRec)) {
        if (!(k in nextRec)) {
          change.removed.add(k);
          delete change.set[k];
          queued = true;
        }
      }
    }

    for (const key of channel.scalarKeys) {
      if (prev[key] === next[key]) continue;
      prev[key] = next[key];
      if (skip) continue;
      pending.scalars[key] = next[key];
      queued = true;
    }

    if (queued && !pending.timer) {
      pending.timer = setTimeout(() => flush(channel), SEND_THROTTLE_MS);
    }
  });
}

export function startMirroring() {
  if (mirroring) return;
  mirroring = true;
  unsubscribers = CHANNELS.map(watchChannel);
}

export function stopMirroring() {
  mirroring = false;
  for (const unsubscribe of unsubscribers) unsubscribe();
  unsubscribers = [];
  for (const pending of pendingByChannel.values()) {
    if (pending.timer) clearTimeout(pending.timer);
  }
  pendingByChannel.clear();
}

/** Apply an incoming session patch without echoing it back out. */
export function applyRemotePatch(channelName: string, patch: ChannelPatch) {
  const channel = channelByName(channelName);
  if (!channel || !patch || typeof patch !== "object") return;
  runWithRemoteApply(() => applyPatch(channel, patch));
}

/** Owner side of the join bootstrap: send my full state to the new member. */
export function sendSnapshotTo(userId: string) {
  postAction({ action: "snapshot", toUserId: userId, state: collectSnapshot() });
}

/** Joiner side: adopt the session's state (under the echo guard). */
export function applyRemoteSnapshot(state: unknown) {
  if (!state || typeof state !== "object") return;
  runWithRemoteApply(() => applySnapshot(state as MirrorSnapshot));
}

/** Save my pre-join state so "Clear" can restore it on exit. */
export function savePreJoinSnapshot() {
  try {
    localStorage.setItem(SNAPSHOT_KEY, jsonSafe(collectSnapshot()));
  } catch {
    // quota — Keep still works, only Clear degrades
  }
}

/** Restore the pre-join state ("Clear") and drop the saved snapshot. */
export function restorePreJoinSnapshot(): boolean {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return false;
    runWithRemoteApply(() => applySnapshot(JSON.parse(raw)));
    localStorage.removeItem(SNAPSHOT_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Keep the session's work — just discard the saved snapshot. */
export function discardPreJoinSnapshot() {
  try {
    localStorage.removeItem(SNAPSHOT_KEY);
  } catch {
    // ignore
  }
}
