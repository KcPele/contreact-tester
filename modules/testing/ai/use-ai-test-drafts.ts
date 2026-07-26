"use client";

import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { useAiDraftApprovalsStore, createAiDraftApproval } from "@/lib/stores/ai-draft-approvals-store";
import { useAiSettingsStore } from "@/lib/stores/ai-settings-store";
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

const DEFAULT_AI_MODEL = process.env.NEXT_PUBLIC_DEFAULT_AI_MODEL ?? "moonshotai/kimi-k2";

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

function boundedInteger(value: number, min: number, max: number, fallback: number) {
  return Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback;
}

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
    const parsed = z.object({ error: z.string() }).safeParse(value);
    throw new Error(parsed.success ? parsed.data.error : "AI draft generation failed.");
  }
  return responseSchema.parse(value).data as AiTestDraftGeneration;
}

export function useAiTestDrafts(backendId: string) {
  const allEndpoints = useEndpointsStore((state) => state.endpoints);
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const profile = useAuthStore((state) => state.profiles[backendId]);
  const settings = useAiSettingsStore((state) =>
    state.backends[backendId] ?? state.settingsFor(backendId)
  );
  const upsertGeneratedCases = useApiTestsStore((state) => state.upsertGeneratedCases);
  const recordApprovals = useAiDraftApprovalsStore((state) => state.recordApprovals);
  const endpoints = useMemo(() => allEndpoints.filter(
    (endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId
  ), [allEndpoints, backendId, defaultProfileId]);
  const [endpointId, setEndpointId] = useState("");
  const [goals, setGoals] = useState<AiDraftGoal[]>([...AI_DRAFT_GOALS]);
  const endpoint = endpoints.find(({ id }) => id === endpointId) ?? endpoints[0];

  const mutation = useMutation({ mutationFn: requestDrafts });

  function toggleGoal(goal: AiDraftGoal) {
    setGoals((current) => current.includes(goal)
      ? current.length === 1 ? current : current.filter((item) => item !== goal)
      : [...current, goal]
    );
  }

  function generate() {
    if (!endpoint) return;
    const maxOutputTokens = boundedInteger(settings.maxTokens - 512, 256, 12_000, 8_000);
    const maxTotalTokens = Math.max(
      maxOutputTokens + 1,
      boundedInteger(settings.maxTokens, 512, 50_000, 50_000)
    );
    mutation.mutate({
      model: DEFAULT_AI_MODEL,
      fallbackModels: [],
      operation: endpointToAiOperation(endpoint, {
        hasAuthentication: endpointUsesAuthentication(endpoint, Boolean(profile?.token)),
      }),
      goals,
      limits: {
        maxCases: boundedInteger(settings.maxRequests, 1, 12, 10),
        maxAssertionsPerCase: 10,
        maxOutputTokens,
        maxTotalTokens,
        maxCostUsd: Math.min(25, Math.max(0.01, settings.maxCostUsd)),
        timeoutMs: 60_000,
      },
      provider: {
        allowFallbacks: false,
        maxPromptUsdPerMillionTokens: 10,
        maxCompletionUsdPerMillionTokens: 10,
      },
      privacy: {
        dataCollection: "deny",
        zeroDataRetention: true,
        shareRequestBodies: false,
        shareResponseBodies: false,
      },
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
