import { CheckCircle2, CircleDashed, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { owaspCoverage, type CoverageStatus } from "@/lib/audit/owasp";
import type { AuditReport } from "@/lib/audit/types";
import { cn } from "@/lib/utils";

const STATUS: Record<CoverageStatus, { icon: typeof CheckCircle2; className: string; label: string }> = {
  failed: { icon: XCircle, className: "border-destructive/30 bg-destructive/5 text-destructive", label: "issues" },
  passed: { icon: CheckCircle2, className: "border-success/30 bg-success/5 text-success", label: "tested" },
  "not-tested": { icon: CircleDashed, className: "text-muted-foreground", label: "not tested" },
};

/** Which OWASP Top 10 categories this report covered, and where it found issues. */
export function OwaspCoverageCard({ report }: { report: AuditReport }) {
  const coverage = owaspCoverage(report);
  const tested = coverage.rows.filter((row) => row.status !== "not-tested").length;
  return (
    <Card>
      <CardHeader>
        <CardTitle>OWASP coverage</CardTitle>
        <CardDescription>{coverage.standard} · {tested} of {coverage.rows.length} categories exercised</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {coverage.rows.map((row) => {
          const style = STATUS[row.status];
          const Icon = style.icon;
          return (
            <div key={row.code} className={cn("flex flex-col gap-1 rounded-lg border p-2.5", style.className)} title={row.name}>
              <span className="flex items-center gap-1.5 font-mono text-xs"><Icon className="size-3.5" /> {row.code.split(":")[0]}</span>
              <span className="line-clamp-2 text-xs text-foreground">{row.name}</span>
              <span className="text-[11px]">{row.status === "failed" ? `${row.findings} finding(s)` : style.label}</span>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
