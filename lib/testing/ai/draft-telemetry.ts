import { ratioBasisPoints } from "../analytics-numbers";
import { compareCodeUnits } from "../deterministic-order";

/**
 * Whether the AI is producing tests anyone keeps.
 *
 * Generation volume is not a success measure — a generator that emits fifty
 * drafts nobody accepts is worse than one that emits three that ship, because
 * it costs money and reviewer attention for nothing. Acceptance is the measure,
 * and acceptance needs both halves recorded.
 *
 * This module exists because an acceptance KPI was built during Step 4 and then
 * removed: only approvals were persisted, so approved ÷ generated computed to
 * 100% forever. A confident false metric is worse than a missing one.
 */

export type AiDraftGenerationRecord = {
  id: string;
  backendId: string;
  endpointId: string;
  /** Every draft the model returned, accepted or not. */
  draftIds: string[];
  generatedAt: string;
  requestId: string;
  resolvedModel: string;
  promptName: string;
  promptVersion: string;
  effectiveCostUsd: number;
};

export type AiDraftOutcome = {
  draftId: string;
  /** Present once the draft was approved into a real case. */
  testCaseId?: string;
  approvedAt?: string;
  /** True when the saved case no longer matches what the model proposed. */
  edited?: boolean;
};

export type AiDraftQualityMetrics = {
  schemaVersion: 1;
  generated: number;
  approved: number;
  edited: number;
  rejected: number;
  /** null when nothing was generated — not zero. */
  acceptanceBasisPoints: number | null;
  /** Of approved drafts, how many needed changing. null when none approved. */
  editBasisPoints: number | null;
  totalCostUsd: number;
  /** Cost per accepted case. null when nothing was accepted. */
  costPerAcceptedUsd: number | null;
  /** Cost spent on drafts nobody kept. */
  wastedCostUsd: number;
  byModel: AiDraftModelMetrics[];
  /** True when generation records exist; false makes every figure unknowable. */
  measurable: boolean;
};

export type AiDraftModelMetrics = {
  resolvedModel: string;
  generated: number;
  approved: number;
  acceptanceBasisPoints: number | null;
  totalCostUsd: number;
};

export type DraftMetricsInput = {
  generations: readonly AiDraftGenerationRecord[];
  outcomes: readonly AiDraftOutcome[];
  /** Restricts to one backend; omit to measure everything retained. */
  backendId?: string;
};

function roundCurrency(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

export function buildAiDraftQualityMetrics(
  input: DraftMetricsInput
): AiDraftQualityMetrics {
  const generations = input.backendId
    ? input.generations.filter((entry) => entry.backendId === input.backendId)
    : input.generations;

  const approvedById = new Map(input.outcomes.map((entry) => [entry.draftId, entry]));
  const generatedIds = new Set(generations.flatMap((entry) => entry.draftIds));

  let approved = 0;
  let edited = 0;
  for (const draftId of generatedIds) {
    const outcome = approvedById.get(draftId);
    if (!outcome?.approvedAt) continue;
    approved += 1;
    if (outcome.edited) edited += 1;
  }

  const generated = generatedIds.size;
  const totalCostUsd = roundCurrency(
    generations.reduce((sum, entry) => sum + entry.effectiveCostUsd, 0)
  );

  const byModel = new Map<string, { generated: number; approved: number; cost: number }>();
  for (const generation of generations) {
    const bucket = byModel.get(generation.resolvedModel) ?? {
      generated: 0,
      approved: 0,
      cost: 0,
    };
    bucket.generated += generation.draftIds.length;
    bucket.approved += generation.draftIds.filter(
      (draftId) => approvedById.get(draftId)?.approvedAt
    ).length;
    bucket.cost += generation.effectiveCostUsd;
    byModel.set(generation.resolvedModel, bucket);
  }

  return {
    schemaVersion: 1,
    generated,
    approved,
    edited,
    rejected: Math.max(generated - approved, 0),
    acceptanceBasisPoints: generated === 0 ? null : ratioBasisPoints(approved, generated),
    editBasisPoints: approved === 0 ? null : ratioBasisPoints(edited, approved),
    totalCostUsd,
    costPerAcceptedUsd: approved === 0 ? null : roundCurrency(totalCostUsd / approved),
    // A rejected draft still cost money. Attributing spend only to accepted
    // work hides the true price of a generator nobody trusts.
    wastedCostUsd:
      generated === 0
        ? 0
        : roundCurrency((totalCostUsd * Math.max(generated - approved, 0)) / generated),
    byModel: [...byModel.entries()]
      .map(([resolvedModel, bucket]) => ({
        resolvedModel,
        generated: bucket.generated,
        approved: bucket.approved,
        acceptanceBasisPoints:
          bucket.generated === 0 ? null : ratioBasisPoints(bucket.approved, bucket.generated),
        totalCostUsd: roundCurrency(bucket.cost),
      }))
      .sort((left, right) => compareCodeUnits(left.resolvedModel, right.resolvedModel)),
    measurable: generations.length > 0,
  };
}
