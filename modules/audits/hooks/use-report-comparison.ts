"use client";

import { useMemo } from "react";
import { compareReports } from "@/lib/audit/compare";
import type { AuditReport } from "@/lib/audit/types";
import { previousReport, useAuditReportsStore } from "@/lib/stores/audit-reports-store";

export function useReportComparison(report: AuditReport) {
  const reports = useAuditReportsStore((state) => state.reports);
  return useMemo(() => {
    const previous = previousReport(reports, report);
    const comparison = compareReports(report, previous);
    return { previous, comparison, newIds: new Set(comparison.introduced.map((finding) => finding.id)) };
  }, [reports, report]);
}
