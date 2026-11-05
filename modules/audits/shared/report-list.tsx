"use client";

import Link from "next/link";
import { ChevronRight, FileSearch } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { AuditReport } from "@/lib/audit/types";
import { relativeTime } from "../utils/format";
import { GradeBadge } from "./grade-badge";

export function ReportList({ reports, emptyText = "Run a scan to see results here." }: { reports: readonly AuditReport[]; emptyText?: string }) {
  if (reports.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon"><FileSearch /></EmptyMedia>
          <EmptyTitle>No reports yet</EmptyTitle>
          <EmptyDescription>{emptyText}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {reports.map((report) => (
        <li key={report.id}>
          <Link href={`/audits/reports/${report.id}`} className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/50">
            <GradeBadge grade={report.grade} score={report.score} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-sm font-medium">
                <span className="truncate">{report.name}</span>
                <Badge variant="outline" className="capitalize">{report.kind}</Badge>
              </p>
              <p className="truncate text-xs text-muted-foreground">{report.subject}</p>
            </div>
            <div className="hidden text-right text-xs text-muted-foreground sm:block">
              <p>{report.findings.length} finding(s)</p>
              <p>{relativeTime(report.startedAt)}</p>
            </div>
            <ChevronRight className="size-4 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
