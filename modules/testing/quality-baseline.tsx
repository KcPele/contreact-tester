"use client";

import { useState } from "react";
import { BookmarkCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { useBaselinesStore } from "@/lib/stores/baselines-store";
import { RETENTION_LIMITS } from "@/lib/testing/retention";
import type { ApiTestRun } from "@/lib/testing/types";

/**
 * Accepted baseline and retention policy.
 *
 * They share a panel because they are coupled: approving a baseline pins its
 * run so retention can never evict it, which is stated here rather than left as
 * a surprise.
 */
export function QualityBaseline({
  backendId,
  latestRun,
}: {
  backendId: string;
  latestRun?: ApiTestRun;
}) {
  const baseline = useBaselinesStore((state) => state.baselines[backendId]);
  const retention = useBaselinesStore((state) => state.retention[backendId]);
  const approve = useBaselinesStore((state) => state.approve);
  const revoke = useBaselinesStore((state) => state.revoke);
  const setRetention = useBaselinesStore((state) => state.setRetention);
  const [reason, setReason] = useState("");

  const policy = retention ?? { maxRunsPerBackend: 50, maxAgeDays: 0 };

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BookmarkCheck className="size-4" /> Baseline and retention
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {baseline ? (
          <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{baseline.snapshot.name}</p>
              <p className="text-xs text-muted-foreground">
                Approved by {baseline.approval.approvedBy} ·{" "}
                {new Date(baseline.approvedAt).toLocaleString()}
                {baseline.approval.reason ? ` · ${baseline.approval.reason}` : ""}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {baseline.snapshot.passed}/{baseline.snapshot.total} passed. This run is pinned and
                will not be removed by retention.
              </p>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => revoke(backendId)}>
              <Trash2 data-icon="inline-start" /> Revoke
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">
              No accepted baseline. Approving the latest run stores an immutable snapshot to compare
              future runs against, and pins it against retention.
            </p>
            <div className="flex flex-wrap gap-2">
              <Input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Why is this the baseline? (optional)"
                aria-label="Baseline reason"
                className="min-w-0 flex-1"
              />
              <Button
                type="button"
                disabled={!latestRun}
                onClick={() => {
                  if (!latestRun) return;
                  approve(latestRun, { approvedBy: "you", ...(reason.trim() ? { reason: reason.trim() } : {}) });
                  setReason("");
                }}
              >
                Approve latest run
              </Button>
            </div>
            {!latestRun && (
              <p className="text-xs text-muted-foreground">Run the suite once before approving.</p>
            )}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="retention-runs">Keep runs per backend</FieldLabel>
            <NumberInput
              id="retention-runs"
              min={RETENTION_LIMITS.minRuns}
              max={RETENTION_LIMITS.maxRuns}
              value={policy.maxRunsPerBackend}
              onValueChange={(value) =>
                setRetention(backendId, { maxRunsPerBackend: value ?? 50 })
              }
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="retention-age">Discard after (days)</FieldLabel>
            <NumberInput
              id="retention-age"
              min={0}
              max={RETENTION_LIMITS.maxAgeDays}
              value={policy.maxAgeDays}
              onValueChange={(value) => setRetention(backendId, { maxAgeDays: value ?? 0 })}
            />
            <FieldDescription>0 keeps runs regardless of age.</FieldDescription>
          </Field>
        </div>
      </CardContent>
    </Card>
  );
}
