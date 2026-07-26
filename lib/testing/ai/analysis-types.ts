import type { AiCost, AiUsage } from "@/lib/ai/types";
import type {
  CoverageAnalysisOutput,
  FailureAnalysisOutput,
} from "@/lib/ai/schemas/analysis-output";

export type AiAnalysisProvenance = Readonly<{
  requestedModel: string;
  resolvedModel: string;
  provider: string;
  promptName: string;
  promptVersion: string;
  promptHash: string;
  inputHash: string;
  modelPolicyHash: string;
  providerPolicyHash: string;
  redactionPolicyVersion: string;
  requestId: string;
  usage: AiUsage;
  cost: AiCost;
  effectiveCostUsd: number;
  costSource: "reported" | "upstream" | "estimated";
  generatedAt: string;
  durationMs: number;
}>;

export type FailureAnalysisResult = Readonly<{
  kind: "failure-explanation";
  output: FailureAnalysisOutput;
  provenance: AiAnalysisProvenance;
}>;

export type CoverageAnalysisResult = Readonly<{
  kind: "coverage-gaps";
  output: CoverageAnalysisOutput;
  provenance: AiAnalysisProvenance;
}>;
