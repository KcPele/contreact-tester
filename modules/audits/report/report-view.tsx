"use client";

import Link from "next/link";
import { ArrowLeft, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AuditReport } from "@/lib/audit/types";
import { ExportMenu } from "../shared/export-menu";
import { ChecksTable } from "../shared/checks-table";
import { FindingsList } from "../shared/findings-list";
import { useReportComparison } from "../hooks/use-report-comparison";
import { AiInsightsPanel } from "./ai-insights-panel";
import { ComparisonCard } from "./comparison-card";
import { OwaspCoverageCard } from "./owasp-coverage-card";
import { ReportHero } from "./report-hero";

/** Full report: hero, comparison, AI review, findings and checks. */
export function ReportView({ report, onDelete }: { report: AuditReport; onDelete?: () => void }) {
  const router = useRouter();
  const { comparison, previous, newIds } = useReportComparison(report);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <Link href="/audits/reports" className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-3" /> All reports
          </Link>
          <h2 className="flex flex-wrap items-center gap-2 font-heading text-2xl font-semibold">
            {report.name} <Badge variant="outline" className="capitalize">{report.kind}</Badge>
          </h2>
          <p className="truncate text-sm text-muted-foreground">{report.subject} · {new Date(report.startedAt).toLocaleString()}</p>
        </div>
        <div className="flex gap-2">
          {onDelete ? (
            <Button variant="ghost" size="icon" aria-label="Delete report" onClick={() => { onDelete(); router.push("/audits/reports"); }}>
              <Trash2 />
            </Button>
          ) : null}
          <ExportMenu report={report} />
        </div>
      </div>
      <ReportHero report={report} />
      {previous ? <ComparisonCard comparison={comparison} previousAt={previous.startedAt} /> : null}
      <OwaspCoverageCard report={report} />
      <AiInsightsPanel report={report} />
      <Tabs defaultValue="findings">
        <TabsList>
          <TabsTrigger value="findings">Findings ({report.findings.length})</TabsTrigger>
          <TabsTrigger value="checks">Checks ({report.checks.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="findings" className="mt-4"><FindingsList findings={report.findings} newIds={previous ? newIds : undefined} /></TabsContent>
        <TabsContent value="checks" className="mt-4"><ChecksTable checks={report.checks} /></TabsContent>
      </Tabs>
    </div>
  );
}
