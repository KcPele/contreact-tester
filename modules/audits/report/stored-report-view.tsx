"use client";

import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useAuditReportsStore } from "@/lib/stores/audit-reports-store";
import { ReportView } from "./report-view";

/** Loads a report saved in this browser by id. */
export function StoredReportView({ id }: { id: string }) {
  const hydrated = useHydrated();
  const report = useAuditReportsStore((state) => state.reports.find((entry) => entry.id === id));
  const removeReport = useAuditReportsStore((state) => state.removeReport);
  if (!hydrated) return <Skeleton className="h-96 w-full" />;
  if (!report) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon"><FileQuestion /></EmptyMedia>
          <EmptyTitle>Report not found</EmptyTitle>
          <EmptyDescription>It may have been deleted or scanned in another browser.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent><Button asChild><Link href="/audits/backend">Run a scan</Link></Button></EmptyContent>
      </Empty>
    );
  }
  return <ReportView report={report} onDelete={() => removeReport(report.id)} />;
}
