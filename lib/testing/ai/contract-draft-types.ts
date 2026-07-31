import type { AiCost, AiUsage } from "@/lib/ai/types";
import type { ContractTestCase } from "@/lib/testing/contract-types";

export type AiGeneratedContractDraft = {
  draftId: string;
  testCase: ContractTestCase;
  purpose: string;
  risk: "low" | "medium" | "high";
  /** Always read-only: a draft never proposes a transaction. */
  safety: "read-only";
  coverageLabels: string[];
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

export type AiContractDraftProvenance = {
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

export type AiContractDraftGeneration = {
  draftOnly: true;
  requiresReview: true;
  drafts: AiGeneratedContractDraft[];
  coverageNotes: string[];
  warnings: string[];
  provenance: AiContractDraftProvenance;
};
