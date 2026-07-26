import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import type { AiGeneratedTestDraft, AiTestDraftProvenance } from "@/lib/testing/ai/types";
import { stableHash } from "@/lib/swagger/hash";
import { safeJSONStorage } from "./safe-storage";

const MAX_APPROVALS = 200;

export type AiDraftApproval = {
  id: string;
  backendId: string;
  endpointId: string;
  testCaseId: string;
  draftId: string;
  approvedAt: string;
  risk: AiGeneratedTestDraft["risk"];
  safety: AiGeneratedTestDraft["safety"];
  coverageLabels: string[];
  generator: AiGeneratedTestDraft["generator"];
  provenance: Pick<
    AiTestDraftProvenance,
    | "requestedModel"
    | "resolvedModel"
    | "provider"
    | "promptName"
    | "promptVersion"
    | "promptHash"
    | "inputHash"
    | "redactionPolicyVersion"
    | "requestId"
    | "effectiveCostUsd"
    | "costSource"
    | "generatedAt"
  >;
};

const approvalSchema = z.object({
  id: z.string(),
  backendId: z.string(),
  endpointId: z.string(),
  testCaseId: z.string(),
  draftId: z.string(),
  approvedAt: z.iso.datetime(),
  risk: z.enum(["low", "medium", "high"]),
  safety: z.enum(["read-only", "state-changing", "destructive", "load", "security"]),
  coverageLabels: z.array(z.string().max(50)).max(12),
  generator: z.object({
    name: z.string(),
    version: z.string(),
    promptName: z.string(),
    promptVersion: z.string(),
  }),
  provenance: z.object({
    requestedModel: z.string(),
    resolvedModel: z.string(),
    provider: z.string(),
    promptName: z.string(),
    promptVersion: z.string(),
    promptHash: z.string(),
    inputHash: z.string(),
    redactionPolicyVersion: z.string(),
    requestId: z.string(),
    effectiveCostUsd: z.number().finite().nonnegative(),
    costSource: z.enum(["reported", "upstream", "estimated"]),
    generatedAt: z.iso.datetime(),
  }),
});

type AiDraftApprovalsState = {
  approvals: AiDraftApproval[];
  recordApprovals: (approvals: AiDraftApproval[]) => void;
};

export function createAiDraftApproval(
  backendId: string,
  draft: AiGeneratedTestDraft,
  provenance: AiTestDraftProvenance,
  approvedAt: string
): AiDraftApproval {
  return {
    id: `ai-approval-${stableHash(`${backendId}:${draft.draftId}:${approvedAt}`)}`,
    backendId,
    endpointId: draft.testCase.endpointId,
    testCaseId: draft.testCase.id,
    draftId: draft.draftId,
    approvedAt,
    risk: draft.risk,
    safety: draft.safety,
    coverageLabels: [...draft.coverageLabels],
    generator: { ...draft.generator },
    provenance: {
      requestedModel: provenance.requestedModel,
      resolvedModel: provenance.resolvedModel,
      provider: provenance.provider,
      promptName: provenance.promptName,
      promptVersion: provenance.promptVersion,
      promptHash: provenance.promptHash,
      inputHash: provenance.inputHash,
      redactionPolicyVersion: provenance.redactionPolicyVersion,
      requestId: provenance.requestId,
      effectiveCostUsd: provenance.effectiveCostUsd,
      costSource: provenance.costSource,
      generatedAt: provenance.generatedAt,
    },
  };
}

export const useAiDraftApprovalsStore = create<AiDraftApprovalsState>()(
  persist(
    (set) => ({
      approvals: [],
      recordApprovals: (approvals) => set((state) => ({
        approvals: [...approvals, ...state.approvals]
          .filter((approval, index, all) =>
            all.findIndex(({ testCaseId }) => testCaseId === approval.testCaseId) === index
          )
          .slice(0, MAX_APPROVALS),
      })),
    }),
    {
      name: "ct-ai-draft-approvals",
      storage: safeJSONStorage(),
      partialize: ({ approvals }) => ({ approvals }),
      merge: (persisted, current) => ({
        ...current,
        approvals: z.array(approvalSchema).max(MAX_APPROVALS).catch([]).parse(
          (persisted as { approvals?: unknown } | undefined)?.approvals
        ),
      }),
    }
  )
);
