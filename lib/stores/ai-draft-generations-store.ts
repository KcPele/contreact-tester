import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { stableHash } from "@/lib/swagger/hash";
import type { AiDraftGenerationRecord } from "@/lib/testing/ai/draft-telemetry";
import type { AiGeneratedTestDraft, AiTestDraftProvenance } from "@/lib/testing/ai/types";
import { safeJSONStorage } from "./safe-storage";

/**
 * What the model produced, whether or not anyone kept it.
 *
 * Approvals alone cannot answer "is this generator any good": approved ÷
 * generated computes to 100% when only approvals are stored. Recording the
 * generation is the half that makes acceptance measurable.
 *
 * Only counts and provenance are kept — never the draft bodies. A rejected
 * draft's content is not evidence of anything and would grow without bound.
 */

const MAX_GENERATIONS = 300;

const generationSchema = z.object({
  id: z.string(),
  backendId: z.string(),
  endpointId: z.string(),
  draftIds: z.array(z.string().max(200)).max(50),
  generatedAt: z.iso.datetime(),
  requestId: z.string(),
  resolvedModel: z.string(),
  promptName: z.string(),
  promptVersion: z.string(),
  effectiveCostUsd: z.number().finite().nonnegative(),
});

type AiDraftGenerationsState = {
  generations: AiDraftGenerationRecord[];
  recordGeneration: (record: AiDraftGenerationRecord) => void;
  clear: (backendId: string) => void;
};

export function createAiDraftGenerationRecord(
  backendId: string,
  drafts: readonly AiGeneratedTestDraft[],
  provenance: AiTestDraftProvenance
): AiDraftGenerationRecord {
  return {
    id: `ai-generation-${stableHash(`${backendId}:${provenance.requestId}`)}`,
    backendId,
    endpointId: drafts[0]?.testCase.endpointId ?? "",
    draftIds: drafts.map((draft) => draft.draftId),
    generatedAt: provenance.generatedAt,
    requestId: provenance.requestId,
    resolvedModel: provenance.resolvedModel,
    promptName: provenance.promptName,
    promptVersion: provenance.promptVersion,
    effectiveCostUsd: provenance.effectiveCostUsd,
  };
}

export const useAiDraftGenerationsStore = create<AiDraftGenerationsState>()(
  persist(
    (set) => ({
      generations: [],
      recordGeneration: (record) =>
        set((state) => ({
          // Keyed by request id: re-rendering a result must not inflate the
          // denominator, which would understate acceptance.
          generations: [record, ...state.generations.filter((entry) => entry.id !== record.id)]
            .slice(0, MAX_GENERATIONS),
        })),
      clear: (backendId) =>
        set((state) => ({
          generations: state.generations.filter((entry) => entry.backendId !== backendId),
        })),
    }),
    {
      name: "ct-ai-draft-generations",
      storage: safeJSONStorage(),
      partialize: ({ generations }) => ({ generations }),
      merge: (persisted, current) => ({
        ...current,
        generations: z
          .array(generationSchema)
          .max(MAX_GENERATIONS)
          .catch([])
          .parse((persisted as { generations?: unknown } | undefined)?.generations),
      }),
    }
  )
);
