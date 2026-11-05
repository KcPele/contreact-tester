"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { runSpecAudit } from "@/lib/audit/spec/spec-audit";
import { useAuditReportsStore } from "@/lib/stores/audit-reports-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { parseAnySpecText } from "@/lib/swagger/parse-any-spec";
import { fetchOpenApiDocument } from "@/modules/backends/openapi-url-import";
import { useFileText } from "@/components/hooks/use-file-text";

/** Static audit of an OpenAPI document from a backend, URL, file or paste. Runs in the browser. */
export function useSpecAudit() {
  const router = useRouter();
  const addReport = useAuditReportsStore((state) => state.addReport);
  const profiles = useAuthStore((state) => state.profiles);
  const withSpecs = Object.values(profiles).filter((profile) => profile.specSourceUrl);
  const [url, setUrl] = useState(withSpecs[0]?.specSourceUrl ?? "");
  const source = useFileText();

  const audit = useMutation({
    mutationFn: async (from: "url" | "text") => {
      const text = from === "url" ? (await fetchOpenApiDocument(url)).text : source.text;
      const report = runSpecAudit(parseAnySpecText(text).spec, from === "url" ? { subject: url } : {});
      return report;
    },
    onSuccess: (report) => {
      addReport(report);
      toast.success(`Spec audited — grade ${report.grade}, ${report.findings.length} finding(s)`);
      router.push(`/audits/reports/${report.id}`);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not audit the specification"),
  });

  return {
    backends: withSpecs.map((profile) => ({ id: profile.id, name: profile.name, url: profile.specSourceUrl! })),
    url,
    setUrl,
    source,
    auditUrl: () => audit.mutate("url"),
    auditText: () => audit.mutate("text"),
    running: audit.isPending,
  };
}
