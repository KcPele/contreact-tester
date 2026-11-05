"use client";

import { useMemo } from "react";
import { AUDIT_SEVERITIES, type AuditReport, type AuditSeverity } from "@/lib/audit/types";
import { useAuditReportsStore } from "@/lib/stores/audit-reports-store";

/** Latest report per subject and open findings across them. */
export function useAuditOverview() {
  const reports = useAuditReportsStore((state) => state.reports);
  const triage = useAuditReportsStore((state) => state.triage);
  return useMemo(() => {
    const latest = new Map<string, AuditReport>();
    for (const report of reports) {
      const key = `${report.kind}:${report.subject}`;
      const current = latest.get(key);
      if (!current || current.startedAt < report.startedAt) latest.set(key, report);
    }
    const subjects = [...latest.values()].sort((left, right) => left.score - right.score);
    const open = Object.fromEntries(AUDIT_SEVERITIES.map((level) => [level, 0])) as Record<AuditSeverity, number>;
    for (const report of subjects) {
      for (const finding of report.findings) {
        if ((triage[finding.id] ?? "open") === "open") open[finding.severity] += 1;
      }
    }
    const averageScore = subjects.length ? Math.round(subjects.reduce((sum, report) => sum + report.score, 0) / subjects.length) : null;
    return { subjects, open, averageScore, recent: reports.slice(0, 6), total: reports.length };
  }, [reports, triage]);
}
