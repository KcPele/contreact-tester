"use client";

import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { aiRequestErrorFrom } from "@/lib/ai/client-error";
import { mirrorTestingProject } from "@/lib/stores/sync/evidence-sync";
import type { SupervisedAgentLoopResult } from "@/lib/testing/ai/agent-loop";
import type { TestingProjectManifest } from "@/lib/testing/project-manifest";

/**
 * Drives one supervised agent run.
 *
 * The agent works from the stored project, so the project is mirrored first —
 * otherwise the server would correctly refuse, having nothing scoped to this
 * team to work from.
 *
 * Approvals accumulate across attempts within a single objective. A run that
 * stops for confirmation is resumed by re-sending the same objective with the
 * granted confirmation id; nothing is retried automatically, because an
 * automatic retry of a state-changing action is exactly what the confirmation
 * exists to prevent.
 */

export const AGENT_LIMITS = {
  maxModelRequests: 6,
  maxToolTurns: 10,
  maxTestRequests: 8,
  maxTokens: 24_000,
  maxCostUsd: 0.5,
  maxElapsedMs: 90_000,
  maxOutputTokens: 2_000,
} as const;

export function useAiAgentRun(
  backendId: string,
  buildManifest: () => Promise<TestingProjectManifest>
) {
  const [objective, setObjective] = useState("");
  const [approvals, setApprovals] = useState<string[]>([]);
  const controllerRef = useRef<AbortController | undefined>(undefined);

  const mutation = useMutation({
    mutationFn: async (input: {
      objective: string;
      approvals: string[];
    }): Promise<SupervisedAgentLoopResult> => {
      const manifest = await buildManifest();
      const mirrored = await mirrorTestingProject(backendId, manifest);
      if (!mirrored) {
        throw new Error("The project could not be mirrored for the agent. Are you signed in?");
      }
      const controller = new AbortController();
      controllerRef.current = controller;
      const response = await fetch("/api/ai/runs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          backendId,
          objective: input.objective,
          approvals: input.approvals.map((confirmationId) => ({ confirmationId })),
          limits: AGENT_LIMITS,
        }),
      });
      const value: unknown = await response.json();
      if (!response.ok) throw aiRequestErrorFrom(value, "Supervised AI test agent failed.");
      return (value as { data: SupervisedAgentLoopResult }).data;
    },
  });

  function start() {
    const trimmed = objective.trim();
    if (trimmed.length === 0) return;
    setApprovals([]);
    mutation.mutate({ objective: trimmed, approvals: [] });
  }

  /** Grants the pending confirmation and re-runs the same objective. */
  function approveAndResume() {
    const confirmationId = mutation.data?.confirmation?.confirmationId;
    if (!confirmationId) return;
    const next = [...new Set([...approvals, confirmationId])];
    setApprovals(next);
    mutation.mutate({ objective: objective.trim(), approvals: next });
  }

  function cancel() {
    controllerRef.current?.abort();
    toast.info("Agent run cancelled.");
  }

  return {
    objective,
    setObjective,
    start,
    cancel,
    approveAndResume,
    approvals,
    result: mutation.data,
    isPending: mutation.isPending,
    error: mutation.error,
    /** True while a state-changing action is waiting on a human. */
    awaitingApproval: mutation.data?.stopReason === "approval_required",
  };
}
