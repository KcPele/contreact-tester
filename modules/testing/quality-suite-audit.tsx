"use client";

import { ClipboardList } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  SUITE_AUDIT_LABELS,
  type SuiteAuditReport,
} from "@/lib/testing/suite-audit";

/**
 * A periodic review of the suite itself.
 *
 * Generation makes tests cheap to add, and cheap-to-add tests accumulate. This
 * is the documented mitigation: every finding is a question for a human, never
 * an instruction, and nothing here deletes anything.
 *
 * When there is too little history to judge, the panel says so rather than
 * reporting an empty list as a clean bill of health.
 */
export function QualitySuiteAudit({ report }: { report: SuiteAuditReport }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardList className="size-4" /> Suite audit
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          {report.reviewedCases} case(s) reviewed against {report.runsConsidered} retained run(s).
          {report.sufficientHistory
            ? ""
            : " Too little history for the age-based findings to mean much yet."}
        </p>

        {report.findings.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing to review. Every case runs, has failed at least once, and asserts something
            about the data.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {report.findings.slice(0, 25).map((finding) => (
              <li
                key={`${finding.testCaseId}-${finding.kind}`}
                className="rounded-lg border p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{SUITE_AUDIT_LABELS[finding.kind]}</Badge>
                  <span className="min-w-0 truncate text-sm font-medium">
                    {finding.testCaseName}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{finding.detail}</p>
                <p className="mt-1 text-xs italic text-muted-foreground">{finding.question}</p>
              </li>
            ))}
          </ul>
        )}
        {report.findings.length > 25 ? (
          <p className="text-xs text-muted-foreground">
            {report.findings.length - 25} further finding(s) not shown.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
