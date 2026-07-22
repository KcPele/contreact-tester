import type { AiCost, AiUsage } from "@/lib/ai/types";
import type { ApiTestCase } from "@/lib/testing/types";

export type AiDraftSafety =
  | "read-only"
  | "state-changing"
  | "destructive"
  | "load"
  | "security";

export type AiGeneratedTestDraft = {
  draftId: string;
  testCase: ApiTestCase;
  purpose: string;
  risk: "low" | "medium" | "high";
  safety: AiDraftSafety;
  coverageLabels: string[];
  preconditions: string[];
  cleanupNeeds: string[];
  rationale: string;
  evidenceReferences: string[];
  assumptions: string[];
  generator: {
    name: string;
    version: string;
    promptName: string;
    promptVersion: string;
  };
};

export type AiTestDraftProvenance = {
  requestedModel: string;
  resolvedModel: string;
  provider: string;
  promptName: string;
  promptVersion: string;
  promptHash: string;
  inputHash: string;
  redactionPolicyVersion: string;
  requestId: string;
  usage: AiUsage;
  cost: AiCost;
  effectiveCostUsd: number;
  costSource: "reported" | "upstream" | "estimated";
  generatedAt: string;
};

export type AiTestDraftGeneration = {
  draftOnly: true;
  requiresReview: true;
  drafts: AiGeneratedTestDraft[];
  coverageNotes: string[];
  warnings: string[];
  provenance: AiTestDraftProvenance;
};
