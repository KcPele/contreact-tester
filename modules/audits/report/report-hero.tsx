import { Card, CardContent } from "@/components/ui/card";
import type { AuditReport } from "@/lib/audit/types";
import { GradeBadge } from "../shared/grade-badge";
import { SeveritySummary } from "../shared/severity-summary";
import { duration } from "../utils/format";

/** Grade, severity breakdown and scan facts at a glance. */
export function ReportHero({ report }: { report: AuditReport }) {
  const stats = [
    ["Targets", String(report.targets)],
    ["Requests", String(report.requestsSent)],
    ["Duration", duration(report.durationMs)],
    ["Findings", String(report.findings.length)],
  ];
  return (
    <Card>
      <CardContent className="flex flex-col gap-6 md:flex-row md:items-center">
        <div className="flex items-center gap-6 md:border-r md:pr-8">
          <GradeBadge grade={report.grade} score={report.score} />
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
            {stats.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <SeveritySummary counts={report.counts} />
          {Object.keys(report.facts).length ? (
            <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {Object.entries(report.facts).map(([key, value]) => (
                <div key={key} className="flex gap-1"><dt className="capitalize">{key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()}:</dt><dd className="text-foreground">{value}</dd></div>
              ))}
            </dl>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
