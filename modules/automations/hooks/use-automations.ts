"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { defineAbilityFor } from "@/lib/auth/abilities";
import type { Automation, AutomationInput, AutomationRun } from "@/lib/automations/types";
import { useCurrentUser } from "@/lib/hooks/use-current-user";
import { api } from "./api";

export const AUTOMATIONS_KEY = ["automations"] as const;

/** Team automations plus create/update/delete/run. */
export function useAutomations() {
  const queryClient = useQueryClient();
  const { role } = useCurrentUser();
  const ability = defineAbilityFor({ role });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: AUTOMATIONS_KEY });

  const list = useQuery({
    queryKey: AUTOMATIONS_KEY,
    queryFn: () => api<{ automations: Automation[] }>("/api/automations").then((data) => data.automations),
    refetchInterval: 30_000,
  });

  const create = useMutation({
    mutationFn: (input: AutomationInput) => api<{ automation: Automation }>("/api/automations", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: () => { toast.success("Automation created"); void invalidate(); },
    onError: (error) => toast.error(error.message),
  });

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      api<{ automation: Automation }>(`/api/automations/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: () => void invalidate(),
    onError: (error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/automations/${id}`, { method: "DELETE" }),
    onSuccess: () => { toast.success("Automation deleted"); void invalidate(); },
    onError: (error) => toast.error(error.message),
  });

  const run = useMutation({
    mutationFn: (id: string) => api<{ run: AutomationRun }>(`/api/automations/${id}/run`, { method: "POST" }).then((data) => data.run),
    onSuccess: (result) => {
      const notify = result.status === "passed" ? toast.success : toast.error;
      notify(`${result.status}: ${result.summary}`);
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: ["automation-runs", result.automationId] });
    },
    onError: (error) => toast.error(error.message),
  });

  return {
    automations: list.data ?? [],
    loading: list.isLoading,
    error: list.error,
    unauthenticated: list.error?.message === "Not authenticated",
    create,
    update,
    remove,
    run,
    canManage: ability.can("create", "Automation"),
  };
}
