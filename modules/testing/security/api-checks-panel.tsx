"use client";

import { ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  CATEGORY_LABELS,
  type ApiSecurityReport,
  type ApiSecuritySeverity,
} from "@/lib/testing/security/api-checks";

/**
 * OWASP API Top 10 findings read from evidence you already have.
 *
 * Categories with nothing to read are listed separately rather than counted as
 * clean. An empty findings list from an API nobody exercised says nothing about
 * the API.
 */

const SEVERITY_STYLES: Record<ApiSecuritySeverity, string> = {
  high: "bg-destructive/10 text-destructive",
  medium: "bg-muted text-muted-foreground",
  low: "bg-muted text-muted-foreground",
};

export function ApiChecksPanel({ report }: { report: ApiSecurityReport }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldAlert className="size-4" /> API security checks
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Passive only — these read your endpoint documentation and the responses past runs
          produced. Nothing is sent. Access-control categories are covered by the persona matrix
          below, where you state the expected boundary first.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <Badge className={SEVERITY_STYLES.high}>{report.counts.high} high</Badge>
          <Badge variant="outline">{report.counts.medium} medium</Badge>
          <Badge variant="outline">{report.counts.low} low</Badge>
        </div>

        {report.notAssessed.length > 0 ? (
          <div className="rounded-lg border border-dashed p-3">
            <p className="text-xs font-medium text-muted-foreground">Not assessed</p>
            <ul className="mt-1 flex flex-col gap-1 text-xs text-muted-foreground">
              {report.notAssessed.map((entry) => (
                <li key={entry.category}>
                  {CATEGORY_LABELS[entry.category]} — {entry.reason}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {report.findings.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing found in the categories that could be assessed.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {report.findings.slice(0, 40).map((finding, index) => (
              <li key={`${finding.category}-${index}`} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className={SEVERITY_STYLES[finding.severity]}>{finding.severity}</Badge>
                  <span className="text-sm font-medium">
                    {CATEGORY_LABELS[finding.category]}
                  </span>
                  {finding.operation ? (
                    <span className="font-mono text-xs text-muted-foreground">
                      {finding.operation}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-xs">{finding.detail}</p>
                <p className="mt-1 text-xs text-muted-foreground">{finding.remediation}</p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
