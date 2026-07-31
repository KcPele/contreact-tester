import { describe, expect, it } from "vitest";
import {
  buildAiDraftQualityMetrics,
  type AiDraftGenerationRecord,
  type AiDraftOutcome,
} from "./draft-telemetry";

function generation(
  overrides: Partial<AiDraftGenerationRecord> & { id: string }
): AiDraftGenerationRecord {
  return {
    backendId: "backend-1",
    endpointId: "endpoint-1",
    draftIds: ["d-1", "d-2"],
    generatedAt: "2026-07-31T00:00:00.000Z",
    requestId: overrides.id,
    resolvedModel: "openai/gpt-4o-mini",
    promptName: "generate_tests",
    promptVersion: "v1",
    effectiveCostUsd: 0.01,
    ...overrides,
  };
}

function approved(draftId: string, edited = false): AiDraftOutcome {
  return {
    draftId,
    testCaseId: `case-${draftId}`,
    approvedAt: "2026-07-31T01:00:00.000Z",
    edited,
  };
}

describe("acceptance", () => {
  it("is unknowable rather than perfect when nothing was recorded", () => {
    // The exact failure that forced this metric out of the Step 4 dashboard:
    // with approvals only, approved / generated computes to 100% forever.
    const metrics = buildAiDraftQualityMetrics({
      generations: [],
      outcomes: [approved("d-1"), approved("d-2")],
    });
    expect(metrics.measurable).toBe(false);
    expect(metrics.acceptanceBasisPoints).toBeNull();
    expect(metrics.generated).toBe(0);
  });

  it("measures approved against everything generated", () => {
    const metrics = buildAiDraftQualityMetrics({
      generations: [generation({ id: "g-1" })],
      outcomes: [approved("d-1")],
    });
    expect(metrics.generated).toBe(2);
    expect(metrics.approved).toBe(1);
    expect(metrics.rejected).toBe(1);
    expect(metrics.acceptanceBasisPoints).toBe(5_000);
    expect(metrics.measurable).toBe(true);
  });

  it("ignores an approval for a draft no recorded generation produced", () => {
    const metrics = buildAiDraftQualityMetrics({
      generations: [generation({ id: "g-1", draftIds: ["d-1"] })],
      outcomes: [approved("d-1"), approved("from-an-older-build")],
    });
    expect(metrics.generated).toBe(1);
    expect(metrics.approved).toBe(1);
    expect(metrics.acceptanceBasisPoints).toBe(10_000);
  });

  it("does not double-count a re-recorded generation", () => {
    const metrics = buildAiDraftQualityMetrics({
      generations: [generation({ id: "g-1" }), generation({ id: "g-1" })],
      outcomes: [approved("d-1")],
    });
    expect(metrics.generated).toBe(2);
  });
});

describe("edits", () => {
  it("reports the share of accepted drafts that needed changing", () => {
    const metrics = buildAiDraftQualityMetrics({
      generations: [generation({ id: "g-1" })],
      outcomes: [approved("d-1", true), approved("d-2")],
    });
    expect(metrics.edited).toBe(1);
    expect(metrics.editBasisPoints).toBe(5_000);
  });

  it("is null when nothing was accepted", () => {
    const metrics = buildAiDraftQualityMetrics({
      generations: [generation({ id: "g-1" })],
      outcomes: [],
    });
    expect(metrics.editBasisPoints).toBeNull();
  });
});

describe("cost", () => {
  it("prices an accepted case and names the waste", () => {
    const metrics = buildAiDraftQualityMetrics({
      generations: [generation({ id: "g-1", effectiveCostUsd: 0.04 })],
      outcomes: [approved("d-1")],
    });
    expect(metrics.totalCostUsd).toBe(0.04);
    expect(metrics.costPerAcceptedUsd).toBe(0.04);
    // Half the drafts were rejected, so half the spend bought nothing.
    expect(metrics.wastedCostUsd).toBe(0.02);
  });

  it("has no cost per accepted case when nothing was accepted", () => {
    const metrics = buildAiDraftQualityMetrics({
      generations: [generation({ id: "g-1" })],
      outcomes: [],
    });
    expect(metrics.costPerAcceptedUsd).toBeNull();
    expect(metrics.wastedCostUsd).toBe(0.01);
  });
});

describe("scoping and breakdown", () => {
  it("restricts to one backend", () => {
    const metrics = buildAiDraftQualityMetrics({
      generations: [
        generation({ id: "g-1" }),
        generation({ id: "g-2", backendId: "other", draftIds: ["d-3"] }),
      ],
      outcomes: [approved("d-1"), approved("d-3")],
      backendId: "backend-1",
    });
    expect(metrics.generated).toBe(2);
    expect(metrics.approved).toBe(1);
  });

  it("breaks acceptance down by model, deterministically", () => {
    const metrics = buildAiDraftQualityMetrics({
      generations: [
        generation({ id: "g-1", resolvedModel: "z/model", draftIds: ["d-1"] }),
        generation({ id: "g-2", resolvedModel: "a/model", draftIds: ["d-2", "d-3"] }),
      ],
      outcomes: [approved("d-2")],
    });
    expect(metrics.byModel.map((entry) => entry.resolvedModel)).toEqual([
      "a/model",
      "z/model",
    ]);
    expect(metrics.byModel[0]).toMatchObject({
      generated: 2,
      approved: 1,
      acceptanceBasisPoints: 5_000,
    });
    expect(metrics.byModel[1].acceptanceBasisPoints).toBe(0);
  });
});
