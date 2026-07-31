"use client";

import { Gauge, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import type {
  AggregateAssertion,
  AggregateAssertionResult,
  AggregateEvaluationReport,
} from "@/lib/testing/aggregate-assertions";
import { SUGGESTED_THRESHOLDS } from "@/lib/stores/gate-policy-store";

/**
 * Run thresholds and how the latest run measured against them.
 *
 * The policy and its result live in one card because a threshold with no
 * measurement beside it is a wish. Unmeasurable results render as "not
 * measured" rather than as a pass — a gate that goes green because nothing was
 * sampled is the failure mode this whole panel exists to prevent.
 */

const STATUS_STYLES: Record<AggregateAssertionResult["status"], string> = {
  passed: "border-success/40 bg-success/10 text-success",
  failed: "bg-destructive/10 text-destructive",
  "not-applicable": "bg-muted text-muted-foreground",
};

const STATUS_LABELS: Record<AggregateAssertionResult["status"], string> = {
  passed: "Pass",
  failed: "Fail",
  "not-applicable": "Not measured",
};

export function QualityThresholds({
  assertions,
  report,
  onToggle,
  onRemove,
  onAddSuggested,
}: {
  assertions: readonly AggregateAssertion[];
  report?: AggregateEvaluationReport;
  onToggle: (assertionId: string, enabled: boolean) => void;
  onRemove: (assertionId: string) => void;
  onAddSuggested: (assertion: Omit<AggregateAssertion, "id">) => void;
}) {
  const resultsById = new Map(
    (report?.results ?? []).map((result) => [result.assertionId, result])
  );
  const existingKinds = new Set(assertions.map((entry) => entry.kind));
  const available = SUGGESTED_THRESHOLDS.filter((entry) => !existingKinds.has(entry.kind));

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Gauge className="size-4" /> Run thresholds
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Criteria the whole run must satisfy, not a single response. They travel in the exported
          project, so CI gates on exactly these.
        </p>

        {assertions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No thresholds yet. Add one below to start gating on run-level behaviour.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {assertions.map((assertion) => {
              const result = resultsById.get(assertion.id);
              return (
                <li
                  key={assertion.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium">{assertion.label}</span>
                      {result ? (
                        <Badge className={STATUS_STYLES[result.status]}>
                          {STATUS_LABELS[result.status]}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {result?.message ?? "Run the suite once to measure this."}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Switch
                      checked={assertion.enabled}
                      onCheckedChange={(checked) => onToggle(assertion.id, checked)}
                      aria-label={`Enable ${assertion.label}`}
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => onRemove(assertion.id)}
                      aria-label={`Remove ${assertion.label}`}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {available.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-muted-foreground">Add a threshold</span>
            <div className="flex flex-wrap gap-2">
              {available.map((entry) => (
                <Button
                  key={entry.kind}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onAddSuggested(entry)}
                >
                  <Plus data-icon="inline-start" /> {entry.label}
                </Button>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
