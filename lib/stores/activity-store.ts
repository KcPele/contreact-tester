import { create } from "zustand";

export type ActivityKind = "read" | "write" | "play" | "auth" | "estimate";

export type ActivityEntry = {
  id: string;
  at: number;
  kind: ActivityKind;
  label: string;
  detail: unknown;
  ok: boolean;
  durationMs?: number;
  actorName?: string;
  actorEmail?: string;
};

const MAX_ENTRIES = 300;

type ActivityState = {
  entries: ActivityEntry[];
  log: (entry: Omit<ActivityEntry, "id" | "at">) => void;
  clear: () => void;
};

export const useActivityStore = create<ActivityState>()((set) => ({
  entries: [],
  log: (entry) =>
    set((s) => ({
      entries: [
        { ...entry, id: crypto.randomUUID(), at: Date.now() },
        ...s.entries,
      ].slice(0, MAX_ENTRIES),
    })),
  clear: () => set({ entries: [] }),
}));

/** Convenience for non-hook contexts. */
export function logActivity(entry: Omit<ActivityEntry, "id" | "at">) {
  useActivityStore.getState().log(entry);
}
