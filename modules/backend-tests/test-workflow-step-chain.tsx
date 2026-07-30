"use client";

import { Link2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NumberInput } from "@/components/ui/number-input";
import { Switch } from "@/components/ui/switch";
import type { ContractTestCase } from "@/lib/testing/contract-types";
import type { ApiTestWorkflowStep } from "@/lib/testing/workflow-definitions";

/**
 * The chain-specific parts of a workflow step: which contract case a step runs,
 * and the polling budget when a step waits for the backend to catch up.
 */

export function ContractStepBadge({ step }: { step: ApiTestWorkflowStep }) {
  if (step.kind === "contract") {
    return <Badge variant="outline"><Link2 /> Contract</Badge>;
  }
  if (step.kind === "poll") return <Badge variant="outline">Poll</Badge>;
  return null;
}

export function ContractStepFields({
  step,
  contractTestCases,
}: {
  step: ApiTestWorkflowStep;
  contractTestCases: readonly ContractTestCase[];
}) {
  if (step.kind !== "contract") return null;

  const selected = contractTestCases.find((entry) => entry.id === step.testCaseId);
  return (
    <p className="text-xs text-muted-foreground">
      {selected
        ? `Runs ${selected.functionSignature} in ${selected.mode} mode.`
        : "This contract case no longer exists — pick another or remove the step."}
      {selected?.mode === "write" ? " Writes never run inside a workflow." : ""}
    </p>
  );
}

export function PollStepFields({
  step,
  onUpdate,
  onTogglePoll,
}: {
  step: ApiTestWorkflowStep;
  onUpdate: (stepId: string, patch: Partial<ApiTestWorkflowStep>) => void;
  onTogglePoll: (stepId: string, enabled: boolean) => void;
}) {
  if (step.kind === "contract") return null;
  const polling = step.kind === "poll";

  return (
    <div className="flex flex-col gap-3">
      <Field orientation="horizontal">
        <Switch
          id={`${step.id}-poll`}
          checked={polling}
          onCheckedChange={(enabled) => onTogglePoll(step.id, enabled)}
        />
        <FieldContent>
          <FieldLabel htmlFor={`${step.id}-poll`}>Retry until it passes</FieldLabel>
          <FieldDescription>
            For state the chain has not settled into the backend yet. Bounded, not a sleep.
          </FieldDescription>
        </FieldContent>
      </Field>
      {polling && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${step.id}-timeout`}>Give up after (ms)</FieldLabel>
            <NumberInput
              id={`${step.id}-timeout`}
              min={100}
              max={600_000}
              step={500}
              value={step.poll?.timeoutMs ?? 30_000}
              onValueChange={(timeoutMs) => onUpdate(step.id, {
                poll: {
                  timeoutMs: timeoutMs ?? 30_000,
                  intervalMs: step.poll?.intervalMs ?? 1_000,
                },
              })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${step.id}-interval`}>Wait between tries (ms)</FieldLabel>
            <NumberInput
              id={`${step.id}-interval`}
              min={50}
              max={60_000}
              step={250}
              value={step.poll?.intervalMs ?? 1_000}
              onValueChange={(intervalMs) => onUpdate(step.id, {
                poll: {
                  timeoutMs: step.poll?.timeoutMs ?? 30_000,
                  intervalMs: intervalMs ?? 1_000,
                },
              })}
            />
          </Field>
        </div>
      )}
    </div>
  );
}
