"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { defineAbilityFor } from "@/lib/auth/abilities";
import { useCurrentUser } from "@/lib/hooks/use-current-user";
import type { AuditRecord } from "@/lib/auth/audit";
import type { MonitoringSummary, RunSchedule } from "@/lib/testing/scheduling";
import type { ProductionApproval } from "@/lib/testing/environment-policy";

/**
 * Everything that runs without a person watching.
 *
 * Reads come from the server rather than local state because these are facts
 * about the team, not about this browser: a schedule someone else created and a
 * refusal someone else triggered both have to be visible here.
 */

type SchedulesResponse = {
  ok: true;
  data: { schedules: RunSchedule[]; monitoring: MonitoringSummary };
};

async function readJson<T>(url: string): Promise<T | null> {
  const response = await fetch(url);
  if (!response.ok) return null;
  return (await response.json()) as T;
}

export function useOperations(backendId: string) {
  const queryClient = useQueryClient();
  const { role } = useCurrentUser();
  const ability = defineAbilityFor({ role });
  const [name, setName] = useState("");
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [notifyUrl, setNotifyUrl] = useState("");

  const schedules = useQuery({
    queryKey: ["schedules", backendId],
    queryFn: () => readJson<SchedulesResponse>(`/api/testing/schedules?backendId=${backendId}`),
  });

  const audit = useQuery({
    queryKey: ["audit"],
    queryFn: () => readJson<{ ok: true; data: { events: AuditRecord[] } }>("/api/testing/audit"),
  });

  const approvals = useQuery({
    queryKey: ["approvals"],
    queryFn: () =>
      readJson<{ ok: true; data: { approvals: ProductionApproval[] } }>(
        "/api/testing/approvals"
      ),
  });

  const jobs = useQuery({
    queryKey: ["runner-jobs"],
    queryFn: () =>
      readJson<{
        ok: true;
        data: {
          jobs: Array<{
            id: string;
            backendId: string;
            status: string;
            createdAt: string;
            error?: string;
            passed?: number;
            total?: number;
          }>;
        };
      }>("/api/testing/runners"),
  });

  const create = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/testing/schedules", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          backendId,
          name: name.trim(),
          intervalMinutes,
          ...(notifyUrl.trim() ? { notifyUrl: notifyUrl.trim() } : {}),
        }),
      });
      const value = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(value.error ?? "The schedule could not be created.");
    },
    onSuccess: () => {
      setName("");
      setNotifyUrl("");
      toast.success("Schedule created");
      void queryClient.invalidateQueries({ queryKey: ["schedules", backendId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggle = useMutation({
    mutationFn: async (input: { id: string; enabled: boolean }) => {
      const response = await fetch("/api/testing/schedules", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!response.ok) throw new Error("The schedule could not be updated.");
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["schedules", backendId] }),
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`/api/testing/schedules?id=${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("The schedule could not be removed.");
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["schedules", backendId] }),
    onError: (error: Error) => toast.error(error.message),
  });

  const registerRunner = useMutation({
    mutationFn: async (runnerName: string): Promise<string> => {
      const response = await fetch("/api/testing/runners", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "register", name: runnerName }),
      });
      const value = (await response.json()) as { error?: string; data?: { token: string } };
      if (!response.ok || !value.data) {
        throw new Error(value.error ?? "The runner could not be registered.");
      }
      return value.data.token;
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return {
    ability,
    canSchedule: ability.can("create", "GatePolicy"),
    name,
    setName,
    intervalMinutes,
    setIntervalMinutes,
    notifyUrl,
    setNotifyUrl,
    schedules: schedules.data?.data.schedules ?? [],
    monitoring: schedules.data?.data.monitoring,
    isLoading: schedules.isLoading,
    /** Absent tables or a missing database read as "nothing configured yet". */
    unavailable: schedules.data === null,
    audit: audit.data?.data.events ?? [],
    approvals: approvals.data?.data.approvals ?? [],
    jobs: jobs.data?.data.jobs ?? [],
    create: () => create.mutate(),
    creating: create.isPending,
    toggle: (id: string, enabled: boolean) => toggle.mutate({ id, enabled }),
    remove: (id: string) => remove.mutate(id),
    registerRunner: (runnerName: string) => registerRunner.mutateAsync(runnerName),
  };
}
