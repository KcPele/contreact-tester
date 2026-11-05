"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import type { AuditKind } from "@/lib/audit/types";
import { useAuditReportsStore } from "@/lib/stores/audit-reports-store";
import { ReportList } from "../shared/report-list";

export function ReportsIndexView() {
  const hydrated = useHydrated();
  const reports = useAuditReportsStore((state) => state.reports);
  const clear = useAuditReportsStore((state) => state.clear);
  const [kind, setKind] = useState<"all" | AuditKind>("all");
  if (!hydrated) return <Skeleton className="h-64 w-full" />;
  const visible = kind === "all" ? reports : reports.filter((report) => report.kind === kind);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <Tabs value={kind} onValueChange={(value) => setKind(value as typeof kind)}>
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="backend">Backend</TabsTrigger>
            <TabsTrigger value="frontend">Frontend</TabsTrigger>
            <TabsTrigger value="spec">Spec</TabsTrigger>
            <TabsTrigger value="dependencies">Dependencies</TabsTrigger>
          </TabsList>
        </Tabs>
        {reports.length ? <Button variant="ghost" size="sm" onClick={clear}>Clear history</Button> : null}
      </div>
      <ReportList reports={visible} />
    </div>
  );
}
