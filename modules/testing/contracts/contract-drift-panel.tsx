"use client";

import { useRef } from "react";
import { GitCompare, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { SpecDiffReport } from "@/lib/spec-diff/types";
import type { VersionProposal } from "@/lib/contracts-api/lifecycle";

/**
 * What changed since a previous version, and who it breaks.
 *
 * Breaking changes lead and are counted separately from additive ones, because
 * they are different decisions: one needs a migration plan, the other needs a
 * changelog line.
 *
 * The version is **derived from the diff, not typed**. Letting someone number a
 * breaking change as a patch would make the version decorative — and every
 * consumer's dependency range would pick it up automatically.
 */
export function ContractDriftPanel({
  report,
  baselineName,
  error,
  onCompare,
  currentVersion,
  onCurrentVersionChange,
  proposal,
  policyIssues,
}: {
  report?: SpecDiffReport;
  baselineName?: string;
  error?: string;
  onCompare: (file: File) => void;
  currentVersion: string;
  onCurrentVersionChange: (value: string) => void;
  proposal?: VersionProposal;
  policyIssues: readonly { operationKey: string; detail: string }[];
}) {
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <GitCompare className="size-4" /> Change since a previous version
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Upload the previous OpenAPI document. It is compared against the endpoints configured
          here now, and each change is classified by who it breaks.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onCompare(file);
              event.target.value = "";
            }}
          />
          <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
            <Upload data-icon="inline-start" /> Choose previous spec
          </Button>
          {baselineName ? (
            <span className="text-xs text-muted-foreground">Comparing against {baselineName}</span>
          ) : null}
        </div>

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        {report ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                className={
                  report.breaking > 0
                    ? "bg-destructive/10 text-destructive"
                    : "border-success/40 bg-success/10 text-success"
                }
              >
                {report.breaking} breaking
              </Badge>
              <Badge variant="outline">{report.additive} additive</Badge>
              <span className="text-xs text-muted-foreground">
                {report.compared} operation(s) compared
                {report.unchecked.length > 0
                  ? ` · ${report.unchecked.length} undocumented, so not comparable`
                  : ""}
              </span>
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">Current version</span>
                <Input
                  value={currentVersion}
                  onChange={(event) => onCurrentVersionChange(event.target.value)}
                  className="w-32 font-mono"
                  aria-label="Current contract version"
                />
              </div>
              {proposal ? (
                <p className="text-sm">
                  Next version{" "}
                  <span className="font-mono font-semibold">{proposal.proposed}</span>{" "}
                  <span className="text-xs text-muted-foreground">({proposal.reason})</span>
                </p>
              ) : null}
            </div>

            {policyIssues.length > 0 ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3">
                <p className="text-sm font-medium text-destructive">Deprecation policy</p>
                <ul className="mt-1 flex list-disc flex-col gap-1 pl-4 text-xs">
                  {policyIssues.map((issue) => (
                    <li key={issue.operationKey}>
                      <span className="font-mono">{issue.operationKey}</span>: {issue.detail}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <ul className="flex flex-col gap-1">
              {report.changes
                .filter((change) => change.impact !== "neutral")
                .slice(0, 50)
                .map((change, index) => (
                  <li
                    key={`${change.operationKey}-${change.location}-${index}`}
                    className="rounded-lg border px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={change.impact === "breaking" ? "destructive" : "outline"}
                      >
                        {change.impact}
                      </Badge>
                      <span className="font-mono">{change.operationKey}</span>
                      {change.direction ? (
                        <span className="text-muted-foreground">{change.direction}</span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      <span className="font-mono">{change.location}</span> — {change.detail}
                    </p>
                  </li>
                ))}
            </ul>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
