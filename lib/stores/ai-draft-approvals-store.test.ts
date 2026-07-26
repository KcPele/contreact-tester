import { describe, expect, test } from "vitest";
import type { AiGeneratedTestDraft, AiTestDraftProvenance } from "@/lib/testing/ai/types";
import { createAiDraftApproval } from "./ai-draft-approvals-store";

describe("createAiDraftApproval", () => {
  test("stores review provenance without prompt or credential values", () => {
    const draft = {
      draftId: "draft-1",
      testCase: { id: "case-1", endpointId: "endpoint-1" },
      risk: "low",
      safety: "read-only",
      coverageLabels: ["happy-path"],
      generator: {
        name: "generator",
        version: "1",
        promptName: "prompt",
        promptVersion: "1",
      },
    } as AiGeneratedTestDraft;
    const provenance = {
      requestedModel: "configured/model",
      resolvedModel: "configured/model",
      provider: "provider",
      promptName: "prompt",
      promptVersion: "1",
      promptHash: "prompt-hash",
      inputHash: "input-hash",
      redactionPolicyVersion: "1",
      requestId: "request-1",
      effectiveCostUsd: 0.01,
      costSource: "reported",
      generatedAt: "2026-07-26T00:00:00.000Z",
    } as AiTestDraftProvenance;
    const approval = createAiDraftApproval(
      "backend-1",
      draft,
      provenance,
      "2026-07-26T00:01:00.000Z"
    );
    expect(approval).toMatchObject({
      backendId: "backend-1",
      testCaseId: "case-1",
      provenance: { promptHash: "prompt-hash", effectiveCostUsd: 0.01 },
    });
    expect(JSON.stringify(approval)).not.toMatch(/messages|apiKey|token|secret/i);
  });
});
