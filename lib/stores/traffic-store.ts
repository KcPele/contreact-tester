import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import {
  mergeExchanges,
  type RecordedExchange,
  type TrafficSample,
} from "@/lib/contracts-api/traffic-recording";
import { safeJSONStorage } from "./safe-storage";

/**
 * Recorded traffic shape, per backend.
 *
 * Recording is **off by default and per backend**. Turning it on is a decision
 * about a specific API, not a global switch somebody forgets is on.
 *
 * Nothing here leaves the browser and nothing here is a value: only paths,
 * types, statuses, and counts. Real traffic carries tokens and customer data,
 * and a testing tool that quietly accumulates those becomes a liability.
 */

const MAX_SAMPLES_PER_BACKEND = 200;

const sampleSchema = z.object({
  id: z.string(),
  operationKey: z.string(),
  method: z.string(),
  path: z.string(),
  statuses: z.array(z.number().int()).max(50),
  parameters: z.array(z.string().max(200)).max(200),
  requestBodyPaths: z.array(z.string().max(300)).max(300),
  responseBodyPaths: z.array(z.string().max(300)).max(300),
  observations: z.number().int().nonnegative(),
  firstSeenAt: z.string(),
  lastSeenAt: z.string(),
});

type TrafficState = {
  /** Backends with recording switched on. */
  recording: Record<string, boolean>;
  samples: Record<string, TrafficSample[]>;
  setRecording: (backendId: string, enabled: boolean) => void;
  record: (backendId: string, exchange: RecordedExchange) => void;
  clear: (backendId: string) => void;
};

export const useTrafficStore = create<TrafficState>()(
  persist(
    (set, get) => ({
      recording: {},
      samples: {},

      setRecording: (backendId, enabled) =>
        set((state) => ({ recording: { ...state.recording, [backendId]: enabled } })),

      record: (backendId, exchange) => {
        if (!get().recording[backendId]) return;
        set((state) => ({
          samples: {
            ...state.samples,
            [backendId]: mergeExchanges(state.samples[backendId] ?? [], exchange).slice(
              0,
              MAX_SAMPLES_PER_BACKEND
            ),
          },
        }));
      },

      clear: (backendId) =>
        set((state) => ({ samples: { ...state.samples, [backendId]: [] } })),
    }),
    {
      name: "ct-traffic",
      storage: safeJSONStorage(),
      partialize: ({ recording, samples }) => ({ recording, samples }),
      merge: (persisted, current) => {
        const stored = persisted as
          | { recording?: Record<string, boolean>; samples?: Record<string, unknown> }
          | undefined;
        const samples: Record<string, TrafficSample[]> = {};
        for (const [backendId, value] of Object.entries(stored?.samples ?? {})) {
          samples[backendId] = z
            .array(sampleSchema)
            .max(MAX_SAMPLES_PER_BACKEND)
            .catch([])
            .parse(value);
        }
        return { ...current, recording: stored?.recording ?? {}, samples };
      },
    }
  )
);

export function selectTrafficSamples(
  state: TrafficState,
  backendId: string
): TrafficSample[] {
  return state.samples[backendId] ?? [];
}
