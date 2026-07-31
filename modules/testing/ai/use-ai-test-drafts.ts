"use client";

import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { aiRequestErrorFrom } from "@/lib/ai/client-error";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { useAiDraftApprovalsStore, createAiDraftApproval } from "@/lib/stores/ai-draft-approvals-store";
import {
  createAiDraftGenerationRecord,
  useAiDraftGenerationsStore,
} from "@/lib/stores/ai-draft-generations-store";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { endpointToAiOperation } from "@/lib/testing/ai/endpoint-operation";
import type { AiTestDraftGeneration } from "@/lib/testing/ai/types";

export const AI_DRAFT_GOALS = [
  "happy-path",
  "negative-inputs",
  "authentication",
  "boundaries",
  "schema-conformance",
  "failure-recovery",
  "performance",
] as const;

export type AiDraftGoal = (typeof AI_DRAFT_GOALS)[number];

const assertionSchema = z.object({
  id: z.string(),
  kind: z.enum([
    "status-equals",
    "status-in",
    "response-time-under",
    "header-exists",
    "header-equals",
    "body-path-exists",
    "body-path-equals",
    "body-path-type",
    "body-schema",
  ]),
  label: z.string(),
  enabled: z.boolean(),
  path: z.string().optional(),
  expected: z.unknown().optional(),
});

const draftSchema = z.object({
  draftId: z.string(),
  testCase: z.object({
    id: z.string(),
    endpointId: z.string(),
    name: z.string(),
    description: z.string().optional(),
    enabled: z.boolean(),
    requestVariant: z.enum(["default", "without-auth", "missing-required", "invalid-types"]),
    assertions: z.array(assertionSchema),
    source: z.enum(["manual", "generated", "openapi"]),
    createdAt: z.string(),
    updatedAt: z.string(),
  }),
  purpose: z.string(),
  risk: z.enum(["low", "medium", "high"]),
  safety: z.enum(["read-only", "state-changing", "destructive", "load", "security"]),
  coverageLabels: z.array(z.string()),
  preconditions: z.array(z.string()),
  cleanupNeeds: z.array(z.string()),
  rationale: z.string(),
  evidenceReferences: z.array(z.string()),
  assumptions: z.array(z.string()),
  generator: z.object({
    name: z.string(),
    version: z.string(),
    promptName: z.string(),
    promptVersion: z.string(),
  }),
});

const provenanceSchema = z.object({
  requestedModel: z.string(),
  resolvedModel: z.string(),
  provider: z.string(),
  promptName: z.string(),
  promptVersion: z.string(),
  promptHash: z.string(),
  inputHash: z.string(),
  redactionPolicyVersion: z.string(),
  requestId: z.string(),
  usage: z.object({
    promptTokens: z.number(),
    completionTokens: z.number(),
    reasoningTokens: z.number(),
    cachedTokens: z.number(),
    totalTokens: z.number(),
  }),
  cost: z.object({
    reportedUsd: z.number().optional(),
    upstreamInferenceUsd: z.number().optional(),
  }),
  effectiveCostUsd: z.number(),
  costSource: z.enum(["reported", "upstream", "estimated"]),
  generatedAt: z.string(),
});

const responseSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    draftOnly: z.literal(true),
    requiresReview: z.literal(true),
    drafts: z.array(draftSchema),
    coverageNotes: z.array(z.string()),
    warnings: z.array(z.string()),
    provenance: provenanceSchema,
  }),
});

function endpointUsesAuthentication(endpoint: EndpointConfig, hasToken: boolean) {
  if (hasToken) return true;
  const names = [
    ...Object.keys(endpoint.headers ?? {}),
    ...(endpoint.parameterDefinitions ?? []).map(({ name }) => name),
  ];
  return names.some((name) => /authorization|api[-_]?key|token|cookie/i.test(name));
}

async function requestDrafts(body: unknown): Promise<AiTestDraftGeneration> {
  const response = await fetch("/api/ai/generate-tests", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const value: unknown = await response.json();
  if (!response.ok) {
    throw aiRequestErrorFrom(value, "AI draft generation failed.");
  }
  return responseSchema.parse(value).data as AiTestDraftGeneration;
}

export function useAiTestDrafts(backendId: string) {
  const allEndpoints = useEndpointsStore((state) => state.endpoints);
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const profile = useAuthStore((state) => state.profiles[backendId]);
  const upsertGeneratedCases = useApiTestsStore((state) => state.upsertGeneratedCases);
  const recordApprovals = useAiDraftApprovalsStore((state) => state.recordApprovals);
  const recordGeneration = useAiDraftGenerationsStore((state) => state.recordGeneration);
  const endpoints = useMemo(() => allEndpoints.filter(
    (endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId
  ), [allEndpoints, backendId, defaultProfileId]);
  const [endpointId, setEndpointId] = useState("");
  const [goals, setGoals] = useState<AiDraftGoal[]>([...AI_DRAFT_GOALS]);
  const endpoint = endpoints.find(({ id }) => id === endpointId) ?? endpoints[0];

  // Recorded on success, not on approval: acceptance is meaningless without a
  // denominator, and the denominator is everything the model produced.
  const mutation = useMutation({
    mutationFn: requestDrafts,
    onSuccess: (generation) => {
      recordGeneration(
        createAiDraftGenerationRecord(backendId, generation.drafts, generation.provenance)
      );
    },
  });

  function toggleGoal(goal: AiDraftGoal) {
    setGoals((current) => current.includes(goal)
      ? current.length === 1 ? current : current.filter((item) => item !== goal)
      : [...current, goal]
    );
  }

  // Model, budget, routing and privacy are server policy — see lib/ai/draft-policy.ts.
  function generate() {
    if (!endpoint) return;
    mutation.mutate({
      operation: endpointToAiOperation(endpoint, {
        hasAuthentication: endpointUsesAuthentication(endpoint, Boolean(profile?.token)),
      }),
      goals,
    });
  }

  function approve(draftIds: ReadonlySet<string>) {
    if (!endpoint || !mutation.data) return;
    const selected = mutation.data.drafts.filter(({ draftId }) => draftIds.has(draftId));
    if (selected.length === 0) return;
    upsertGeneratedCases(
      endpoint.id,
      selected.map(({ testCase }) => ({ ...testCase, enabled: false }))
    );
    const approvedAt = new Date().toISOString();
    recordApprovals(selected.map((draft) =>
      createAiDraftApproval(backendId, draft, mutation.data!.provenance, approvedAt)
    ));
    toast.success(`${selected.length} AI draft${selected.length === 1 ? "" : "s"} saved disabled for review.`);
  }

  return {
    endpoints,
    endpoint,
    endpointId: endpoint?.id ?? "",
    setEndpointId,
    goals,
    toggleGoal,
    generate,
    approve,
    generation: mutation.data,
    isPending: mutation.isPending,
    error: mutation.error,
  };
}
