"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useAuditOverview } from "../hooks/use-audit-overview";
import { ReportList } from "../shared/report-list";
import { SeveritySummary } from "../shared/severity-summary";
import { OverviewKpis } from "./overview-kpis";
import { QuickActions } from "./quick-actions";

export function AuditOverviewView() {
  const hydrated = useHydrated();
  const overview = useAuditOverview();
  if (!hydrated) return <Skeleton className="h-96 w-full" />;
  return (
    <div className="flex flex-col gap-6">
      <QuickActions />
      <OverviewKpis averageScore={overview.averageScore} subjects={overview.subjects.length} openCritical={overview.open.critical + overview.open.high} total={overview.total} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Open findings</CardTitle></CardHeader>
          <CardContent><SeveritySummary counts={overview.open} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Riskiest targets</CardTitle></CardHeader>
          <CardContent><ReportList reports={overview.subjects.slice(0, 4)} /></CardContent>
        </Card>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-xl font-semibold">Recent reports</h2>
        <ReportList reports={overview.recent} />
      </section>
    </div>
  );
}
