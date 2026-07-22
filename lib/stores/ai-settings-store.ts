import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AiModelTask } from "@/lib/ai/model-policy";
import { safeJSONStorage } from "./safe-storage";

export type BackendAiSettings = {
  modelId?: string;
  task: AiModelTask;
  maxRequests: number;
  maxTokens: number;
  maxCostUsd: number;
  allowFallbacks: boolean;
  zeroDataRetention: boolean;
};

const defaults: BackendAiSettings = {
  modelId: process.env.NEXT_PUBLIC_DEFAULT_AI_MODEL ?? "moonshotai/kimi-k2",
  task: "generation",
  maxRequests: 10,
  maxTokens: 50_000,
  maxCostUsd: 1,
  allowFallbacks: true,
  zeroDataRetention: true,
};

type AiSettingsState = {
  backends: Record<string, BackendAiSettings>;
  settingsFor: (backendId: string) => BackendAiSettings;
  updateSettings: (
    backendId: string,
    patch: Partial<BackendAiSettings>
  ) => void;
};

export const useAiSettingsStore = create<AiSettingsState>()(
  persist(
    (set, get) => ({
      backends: {},
      settingsFor: (backendId) => get().backends[backendId] ?? defaults,
      updateSettings: (backendId, patch) =>
        set((state) => ({
          backends: {
            ...state.backends,
            [backendId]: {
              ...defaults,
              ...state.backends[backendId],
              ...patch,
            },
          },
        })),
    }),
    {
      name: "ct-ai-settings",
      storage: safeJSONStorage(),
      partialize: (state) => ({ backends: state.backends }),
    }
  )
);
