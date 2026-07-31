"use client";

import { ClipboardCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type SpecQualityGrade,
  type SpecQualityReport,
  type SpecQualitySeverity,
} from "@/lib/testing/spec-quality";

/**
 * Spec quality, scored beside coverage because one bounds the other.
 *
 * A coverage percentage derived from an incomplete spec is confidently wrong:
 * every generated case passes and nothing exists for the statuses the spec
 * never declared. Showing the two together makes that ceiling visible.
 */

const GRADE_STYLES: Record<SpecQualityGrade, string> = {
  excellent: "border-success/40 bg-success/10 text-success",
  good: "border-success/40 bg-success/10 text-success",
  fair: "bg-muted text-muted-foreground",
  poor: "bg-destructive/10 text-destructive",
  unknown: "bg-muted text-muted-foreground",
};

const SEVERITY_ORDER: SpecQualitySeverity[] = ["error", "warning", "info"];

export function QualitySpecLint({ report }: { report: SpecQualityReport }) {
  const failing = report.rules
    .filter((rule) => rule.failures > 0)
    .sort(
      (left, right) =>
        SEVERITY_ORDER.indexOf(left.severity) - SEVERITY_ORDER.indexOf(right.severity) ||
        right.failures - left.failures
    );
  const worstEndpoints = [...report.endpoints]
    .filter((entry) => entry.failedRules > 0)
    .sort((left, right) => (left.scoreBasisPoints ?? 0) - (right.scoreBasisPoints ?? 0))
    .slice(0, 5);

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardCheck className="size-4" /> Spec quality
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="font-heading text-3xl font-semibold tabular-nums">
            {report.scoreBasisPoints === null
              ? "—"
              : `${(report.scoreBasisPoints / 100).toFixed(0)}%`}
          </span>
          <Badge className={GRADE_STYLES[report.grade]}>{report.grade}</Badge>
          <span className="text-xs text-muted-foreground">
            across {report.endpointCount} endpoint(s)
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          {report.scoreBasisPoints === null
            ? "No endpoint documents anything a rule can check, so coverage generated from this spec means very little."
            : `${report.counts.error} error · ${report.counts.warning} warning · ${report.counts.info} info. Tests can only be as complete as what the spec declares.`}
        </p>

        {failing.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-muted-foreground">What is missing</span>
            <ul className="flex flex-col gap-2">
              {failing.slice(0, 6).map((rule) => (
                <li key={rule.ruleId} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={rule.severity === "error" ? "destructive" : "outline"}>
                      {rule.severity}
                    </Badge>
                    <span className="text-sm font-medium">{rule.title}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {rule.failures} of {rule.applicable} applicable endpoint(s)
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {worstEndpoints.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Endpoints to document first
            </span>
            <ul className="flex flex-col gap-1">
              {worstEndpoints.map((entry) => (
                <li
                  key={entry.endpointId}
                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <span className="min-w-0 truncate">
                    <span className="text-muted-foreground">{entry.method}</span> {entry.path}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {entry.scoreBasisPoints === null
                      ? "—"
                      : `${(entry.scoreBasisPoints / 100).toFixed(0)}%`}
                    {entry.undocumentedStatuses.length > 0
                      ? ` · missing ${entry.undocumentedStatuses.join(", ")}`
                      : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
