"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import type { AuditReport } from "@/lib/audit/types";
import { useAuditReportsStore } from "@/lib/stores/audit-reports-store";

export function useFrontendAudit() {
  const router = useRouter();
  const addReport = useAuditReportsStore((state) => state.addReport);
  const [url, setUrl] = useState("");
  const [authorized, setAuthorized] = useState(false);

  let valid = false;
  try {
    valid = /^https?:$/.test(new URL(url).protocol);
  } catch {
    valid = false;
  }

  const audit = useMutation({
    mutationFn: async (): Promise<AuditReport> => {
      const response = await fetch("/api/audit/frontend", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, authorized }),
      });
      const body = (await response.json().catch(() => null)) as { ok: boolean; data?: AuditReport; error?: string } | null;
      if (!response.ok || !body?.ok || !body.data) throw new Error(body?.error ?? "Audit failed");
      return body.data;
    },
    onSuccess: (report) => {
      addReport(report);
      toast.success(`${report.facts.framework ?? "Site"} audited — grade ${report.grade}`);
      router.push(`/audits/reports/${report.id}`);
    },
    onError: (error) => toast.error(error.message),
  });

  return { url, setUrl, authorized, setAuthorized, valid, run: () => audit.mutate(), running: audit.isPending, canRun: valid && authorized && !audit.isPending };
}
