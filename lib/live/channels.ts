"use client";

import { useBindingsStore } from "@/lib/stores/bindings-store";
import { useContractResultsStore } from "@/lib/stores/contract-results-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { usePanelsStore } from "@/lib/stores/panels-store";
import { useAuthStore } from "@/lib/stores/auth-store";

/**
 * A mirror channel describes one slice of ephemeral state shared in a live
 * session: which store it lives in, which keys are Record-shaped (diffed and
 * merged key-by-key, last-write-wins) and which are scalars (copied
 * wholesale). Adding a new mirrored slice = adding one descriptor here.
 */
type AnyStore = {
  getState: () => Record<string, unknown>;
  setState: (partial: Record<string, unknown>) => void;
  subscribe: (listener: () => void) => () => void;
};

export type Channel = {
  name: string;
  store: AnyStore;
  recordKeys: string[];
  scalarKeys: string[];
};

/** Diff patch for one channel. */
export type ChannelPatch = {
  records?: Record<string, { set?: Record<string, unknown>; removed?: string[] }>;
  scalars?: Record<string, unknown>;
};

export const CHANNELS: Channel[] = [
  {
    // Contract form inputs as they're typed + drag bindings + array rows.
    name: "values",
    store: useBindingsStore as unknown as AnyStore,
    recordKeys: ["values", "bindings", "arrayCounts"],
    scalarKeys: [],
  },
  {
    // Read results, write receipts, and the write-confirmed refetch clock.
    name: "results",
    store: useContractResultsStore as unknown as AnyStore,
    recordKeys: ["results", "writeConfirmedAt"],
    scalarKeys: [],
  },
  {
    // Endpoint Play responses (the endpoints themselves are team-synced).
    name: "responses",
    store: useEndpointsStore as unknown as AnyStore,
    recordKeys: ["responses"],
    scalarKeys: [],
  },
  {
    // Floating panels opening/closing/moving, mirrored immediately.
    name: "panels",
    store: usePanelsStore as unknown as AnyStore,
    recordKeys: ["panels"],
    scalarKeys: ["zTop"],
  },
  {
    // Backend profiles INCLUDING live auth tokens — session-only sharing;
    // tokens are stripped from persistent workspace sync.
    name: "auth",
    store: useAuthStore as unknown as AnyStore,
    recordKeys: ["profiles", "assignments"],
    scalarKeys: ["defaultProfileId"],
  },
];

export function channelByName(name: string): Channel | undefined {
  return CHANNELS.find((c) => c.name === name);
}

/** Full-state snapshot of every channel — used for join bootstrap and Keep/Clear. */
export type MirrorSnapshot = Record<string, Record<string, unknown>>;

export function collectSnapshot(): MirrorSnapshot {
  const snapshot: MirrorSnapshot = {};
  for (const channel of CHANNELS) {
    const state = channel.store.getState();
    const slice: Record<string, unknown> = {};
    for (const key of [...channel.recordKeys, ...channel.scalarKeys]) {
      slice[key] = state[key];
    }
    snapshot[channel.name] = slice;
  }
  return snapshot;
}

export function applySnapshot(snapshot: MirrorSnapshot) {
  for (const channel of CHANNELS) {
    const slice = snapshot[channel.name];
    if (!slice || typeof slice !== "object") continue;
    const partial: Record<string, unknown> = {};
    for (const key of channel.recordKeys) {
      if (slice[key] && typeof slice[key] === "object") partial[key] = slice[key];
    }
    for (const key of channel.scalarKeys) {
      if (key in slice) partial[key] = slice[key];
    }
    if (Object.keys(partial).length > 0) channel.store.setState(partial);
  }
}

export function applyPatch(channel: Channel, patch: ChannelPatch) {
  const state = channel.store.getState();
  const partial: Record<string, unknown> = {};

  if (patch.records) {
    for (const key of channel.recordKeys) {
      const change = patch.records[key];
      if (!change) continue;
      const current = (state[key] ?? {}) as Record<string, unknown>;
      const next = { ...current, ...(change.set ?? {}) };
      for (const removed of change.removed ?? []) delete next[removed];
      partial[key] = next;
    }
  }
  if (patch.scalars) {
    for (const key of channel.scalarKeys) {
      if (key in patch.scalars) partial[key] = patch.scalars[key];
    }
  }
  if (Object.keys(partial).length > 0) channel.store.setState(partial);
}
