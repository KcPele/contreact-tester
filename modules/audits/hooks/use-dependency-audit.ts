"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import type { AuditReport } from "@/lib/audit/types";
import { useAuditReportsStore } from "@/lib/stores/audit-reports-store";
import { useFileText } from "@/components/hooks/use-file-text";

/** Sends a lockfile to the server, which checks each package against OSV.dev. */
export function useDependencyAudit() {
  const router = useRouter();
  const addReport = useAuditReportsStore((state) => state.addReport);
  const [name, setName] = useState("");
  const source = useFileText();

  const audit = useMutation({
    mutationFn: async (): Promise<AuditReport> => {
      const response = await fetch("/api/audit/dependencies", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: source.text, ...(name.trim() || source.fileName ? { name: name.trim() || source.fileName } : {}) }),
      });
      const body = (await response.json().catch(() => null)) as { ok: boolean; data?: AuditReport; error?: string } | null;
      if (!response.ok || !body?.ok || !body.data) throw new Error(body?.error ?? "Dependency audit failed");
      return body.data;
    },
    onSuccess: (report) => {
      addReport(report);
      toast.success(`${report.facts.packages} packages checked — ${report.findings.length} known vulnerabilit${report.findings.length === 1 ? "y" : "ies"}`);
      router.push(`/audits/reports/${report.id}`);
    },
    onError: (error) => toast.error(error.message),
  });

  return { name, setName, source, run: () => audit.mutate(), running: audit.isPending, canRun: source.text.trim().length > 1 && !audit.isPending };
}
