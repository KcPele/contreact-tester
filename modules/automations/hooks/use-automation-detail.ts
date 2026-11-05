"use client";

import { useQuery } from "@tanstack/react-query";
import type { AutomationRun } from "@/lib/automations/types";
import { api } from "./api";

export type GithubSetup = {
  endpoint: string;
  secret: string;
  secretName: string;
  events: string[];
  contentType: string;
  workflow: string;
};

export function useAutomationRuns(id: string) {
  return useQuery({
    queryKey: ["automation-runs", id],
    queryFn: () => api<{ runs: AutomationRun[] }>(`/api/automations/${id}/runs?reports=1`).then((data) => data.runs),
    refetchInterval: 20_000,
  });
}

export function useGithubSetup(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["automation-github", id],
    queryFn: () => api<GithubSetup>(`/api/automations/${id}/github`),
    enabled,
    staleTime: Infinity,
  });
}
