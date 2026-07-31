"use client";

import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import type {
  StatefulSequencePlan,
  StatefulSequenceSkip,
} from "@/lib/testing/generation/stateful-sequences";

/**
 * Lifecycle sequences proposed from the shape of the paths.
 *
 * Warnings are shown before the button, not after: an assumed identifier field
 * or a missing DELETE changes whether the sequence is safe to run against a
 * shared environment, and that is a decision to make before creating it.
 */
export function StatefulSequenceDialog({
  open,
  onOpenChange,
  plans,
  skipped,
  creating,
  describe,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plans: readonly StatefulSequencePlan[];
  skipped: readonly StatefulSequenceSkip[];
  creating?: string;
  describe: (plan: StatefulSequencePlan) => string[];
  onCreate: (plan: StatefulSequencePlan) => boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="p-6 pb-4">
          <DialogTitle>Generate lifecycle sequences</DialogTitle>
          <DialogDescription>
            Create, read, update, and delete one resource in a single ordered run, carrying the
            created identifier between steps. Deletion runs in teardown so a failure does not leave
            the resource behind.
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[55vh] flex-col gap-3 overflow-y-auto px-6 pb-4">
          {plans.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No resource has both a collection POST and an item operation, so there is no sequence
              to build yet.
            </p>
          )}

          {plans.map((plan) => (
            <div key={plan.resource.collectionPath} className="rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{plan.workflow.name}</p>
                  <p className="truncate font-mono text-xs text-muted-foreground">
                    {plan.resource.collectionPath}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={creating !== undefined}
                  onClick={() => {
                    if (onCreate(plan)) onOpenChange(false);
                  }}
                >
                  {creating === plan.resource.collectionPath ? (
                    <Spinner data-icon="inline-start" />
                  ) : null}
                  Create
                </Button>
              </div>

              <ol className="mt-2 flex flex-col gap-1">
                {describe(plan).map((step) => (
                  <li key={step} className="flex items-center gap-2 text-xs">
                    <Badge variant={step.startsWith("teardown") ? "secondary" : "outline"}>
                      {step.startsWith("teardown") ? "teardown" : "test"}
                    </Badge>
                    <span className="truncate">{step.replace(/^(teardown|test): /, "")}</span>
                  </li>
                ))}
              </ol>

              <p className="mt-2 text-xs text-muted-foreground">
                Carries <code className="font-mono">{plan.variable}</code> from{" "}
                <code className="font-mono">{plan.identifierPath}</code> into every later step.
              </p>

              {plan.warnings.length > 0 && (
                <Alert className="mt-3">
                  <AlertCircle />
                  <AlertTitle>Check before running</AlertTitle>
                  <AlertDescription>
                    <ul className="flex list-disc flex-col gap-1 pl-4">
                      {plan.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
            </div>
          ))}

          {skipped.length > 0 && (
            <div className="rounded-lg border border-dashed p-3">
              <p className="text-xs font-medium text-muted-foreground">Not generated</p>
              <ul className="mt-1 flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">
                {skipped.map((entry) => (
                  <li key={entry.collectionPath}>
                    <span className="font-mono">{entry.collectionPath}</span> — {entry.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter className="border-t p-6">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
