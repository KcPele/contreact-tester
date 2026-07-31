"use client";

import { useMemo, useState } from "react";
import { GitPullRequestArrow } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { selectRunsForBackend, useTestRunsStore } from "@/lib/stores/test-runs-store";
import {
  applyHealingProposals,
  describeHealingDiff,
  proposeHealingChanges,
  type HealingConfidence,
} from "@/lib/testing/self-healing";
import type { ApiTestRun } from "@/lib/testing/types";

/**
 * Proposed repairs for assertions an intentional API change broke.
 *
 * Every proposal is a diff a human accepts or ignores — nothing is applied on
 * its own. Confidence is repetition across recent runs, not a model's opinion:
 * a value that has been stable for three runs is a contract change, one that
 * differs every run is a flaky test, and the second is never proposed.
 */

const CONFIDENCE_STYLES: Record<HealingConfidence, string> = {
  high: "border-success/40 bg-success/10 text-success",
  medium: "bg-muted text-muted-foreground",
  low: "bg-muted text-muted-foreground",
};

export function TestReportHealing({ run }: { run: ApiTestRun }) {
  const allRuns = useTestRunsStore((state) => state.runs);
  const testCases = useApiTestsStore((state) => state.testCases);
  const updateTestCase = useApiTestsStore((state) => state.updateTestCase);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const report = useMemo(
    () =>
      proposeHealingChanges({
        runs: selectRunsForBackend(allRuns, run.backendId),
        testCases,
      }),
    [allRuns, run.backendId, testCases]
  );

  if (report.proposals.length === 0) return null;

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function apply() {
    const result = applyHealingProposals(testCases, report.proposals, selected);
    if (result.applied === 0) {
      toast.info("Nothing was applied — those assertions have changed since.");
      return;
    }
    for (const [index, testCase] of result.cases.entries()) {
      if (testCase !== testCases[index]) {
        updateTestCase(testCase.id, { assertions: testCase.assertions });
      }
    }
    toast.success(
      `Updated ${result.applied} assertion${result.applied === 1 ? "" : "s"}${
        result.skipped > 0 ? `, skipped ${result.skipped} that changed since` : ""
      }.`
    );
    setSelected(new Set());
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border p-4" aria-label="Proposed repairs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-heading text-base font-semibold">
            <GitPullRequestArrow className="size-4" /> Proposed repairs
          </h3>
          <p className="text-sm text-muted-foreground">
            {report.proposals.length} assertion(s) could adopt the observed value.
            {report.unstable > 0
              ? ` ${report.unstable} changed value between runs and were left alone.`
              : ""}
          </p>
        </div>
        <Button type="button" size="sm" disabled={selected.size === 0} onClick={apply}>
          Apply {selected.size || ""} change{selected.size === 1 ? "" : "s"}
        </Button>
      </div>

      <ul className="flex flex-col gap-2">
        {report.proposals.map((proposal) => {
          const diff = describeHealingDiff(proposal);
          return (
            <li key={proposal.id} className="rounded-lg border p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium">
                      {proposal.assertionLabel}
                    </span>
                    <Badge className={CONFIDENCE_STYLES[proposal.confidence]}>
                      {proposal.confidence} confidence
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {proposal.testCaseName} · {proposal.reason}
                  </p>
                  <pre className="mt-2 overflow-x-auto rounded bg-muted/50 p-2 font-mono text-xs">
                    {`- ${diff.before}\n+ ${diff.after}`}
                  </pre>
                </div>
                <Switch
                  size="sm"
                  checked={selected.has(proposal.id)}
                  onCheckedChange={() => toggle(proposal.id)}
                  aria-label={`Apply ${proposal.assertionLabel}`}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
