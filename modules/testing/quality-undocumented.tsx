"use client";

import { FileSearch } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  UNDOCUMENTED_FINDING_LABELS,
  type UndocumentedBehaviourReport,
} from "@/lib/testing/undocumented-behaviour";

/**
 * What the API did that the spec never documented.
 *
 * This is the only check that looks in the opposite direction from an
 * assertion: an assertion checks what someone thought to write down, this
 * checks everything nobody did. An endpoint that documents nothing is reported
 * as unchecked, never as clean.
 */
export function QualityUndocumented({
  report,
}: {
  report?: UndocumentedBehaviourReport;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileSearch className="size-4" /> Undocumented behaviour
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!report ? (
          <p className="text-sm text-muted-foreground">
            Run the suite once to compare responses against what the spec documents.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {report.checked} response(s) compared against documentation
              {report.unchecked > 0
                ? `, ${report.unchecked} not checkable — ${report.undocumentedEndpointIds.length} endpoint(s) document no responses.`
                : "."}
            </p>

            {report.findings.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {report.checked === 0
                  ? "Nothing could be checked, so this is not a clean result."
                  : "Every checked response matched its documentation."}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {report.findings.slice(0, 25).map((finding, index) => (
                  <li
                    key={`${finding.testCaseId}-${finding.kind}-${finding.path ?? index}`}
                    className="rounded-lg border p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">
                        {UNDOCUMENTED_FINDING_LABELS[finding.kind]}
                      </Badge>
                      <span className="truncate text-sm font-medium">{finding.testCaseName}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{finding.detail}</p>
                  </li>
                ))}
              </ul>
            )}
            {report.findings.length > 25 && (
              <p className="text-xs text-muted-foreground">
                {report.findings.length - 25} further finding(s) not shown.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
