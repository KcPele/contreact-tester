"use client";

import { useMemo, useState } from "react";
import type { AuditFinding, AuditSeverity } from "@/lib/audit/types";
import { useAuditReportsStore, type FindingTriage } from "@/lib/stores/audit-reports-store";

export type TriageFilter = FindingTriage | "all";

/** Search, severity and triage filtering over a findings list. */
export function useFindingsFilter(findings: readonly AuditFinding[]) {
  const triage = useAuditReportsStore((state) => state.triage);
  const [query, setQuery] = useState("");
  const [severities, setSeverities] = useState<AuditSeverity[]>([]);
  const [status, setStatus] = useState<TriageFilter>("all");

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return findings.filter((finding) => {
      if (severities.length && !severities.includes(finding.severity)) return false;
      const decision = triage[finding.id] ?? "open";
      if (status !== "all" && decision !== status) return false;
      if (!needle) return true;
      return [finding.title, finding.target, finding.detail, finding.owasp ?? "", finding.cwe ?? ""].some((field) =>
        field.toLowerCase().includes(needle)
      );
    });
  }, [findings, query, severities, status, triage]);

  function toggleSeverity(level: AuditSeverity) {
    setSeverities((current) => (current.includes(level) ? current.filter((entry) => entry !== level) : [...current, level]));
  }

  return { query, setQuery, severities, toggleSeverity, status, setStatus, visible, triage };
}
