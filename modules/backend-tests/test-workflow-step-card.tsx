"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { ApiTestCase, WorkflowPhase } from "@/lib/testing/types";
import type { ApiTestWorkflowStep } from "@/lib/testing/workflow-definitions";
import type { ContractTestCase } from "@/lib/testing/contract-types";
import { TestWorkflowConditionEditor } from "./test-workflow-condition-editor";
import {
  ContractStepBadge,
  ContractStepFields,
  PollStepFields,
} from "./test-workflow-step-chain";
import { TestWorkflowExtractionEditor } from "./test-workflow-extraction-editor";
import type { TestWorkflowStepHandlers } from "./test-workflow-step-list";

const PHASES: WorkflowPhase[] = ["setup", "test", "teardown"];

export function TestWorkflowStepCard({
  step,
  phaseIndex,
  phaseCount,
  testCases,
  contractTestCases,
  onUpdate,
  onRemove,
  onMove,
  onConditions,
  onExtractions,
  onTogglePoll,
}: {
  step: ApiTestWorkflowStep;
  phaseIndex: number;
  phaseCount: number;
  testCases: ApiTestCase[];
  contractTestCases: readonly ContractTestCase[];
  onTogglePoll: (stepId: string, enabled: boolean) => void;
} & TestWorkflowStepHandlers) {
  const isContract = step.kind === "contract";
  const options = isContract ? contractTestCases : testCases;
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base">Step {phaseIndex + 1}</CardTitle>
          <div className="flex items-center gap-1">
            <ContractStepBadge step={step} />
            <Badge variant={step.enabled ? "secondary" : "outline"}>{step.enabled ? "Enabled" : "Disabled"}</Badge>
            <Button type="button" variant="ghost" size="icon" onClick={() => onMove(step.id, -1)} disabled={phaseIndex === 0} aria-label={`Move ${step.phase} step up`}><ArrowUp /></Button>
            <Button type="button" variant="ghost" size="icon" onClick={() => onMove(step.id, 1)} disabled={phaseIndex === phaseCount - 1} aria-label={`Move ${step.phase} step down`}><ArrowDown /></Button>
            <Button type="button" variant="ghost" size="icon" onClick={() => onRemove(step.id)} aria-label={`Remove ${step.phase} step`}><Trash2 /></Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            value={step.testCaseId}
            onValueChange={(testCaseId) => onUpdate(step.id, isContract
              ? {
                  testCaseId,
                  contractId: contractTestCases.find((entry) => entry.id === testCaseId)?.contractId,
                }
              : { testCaseId })}
          >
            <SelectTrigger aria-label={isContract ? "Contract test case" : "Test case"}>
              <SelectValue placeholder="Choose a test case" />
            </SelectTrigger>
            <SelectContent><SelectGroup>
              {options.map((testCase) => <SelectItem key={testCase.id} value={testCase.id}>{testCase.name}</SelectItem>)}
            </SelectGroup></SelectContent>
          </Select>
          <Select value={step.phase} onValueChange={(phase: WorkflowPhase) => onUpdate(step.id, { phase })}>
            <SelectTrigger aria-label="Workflow phase"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>
              {PHASES.map((phase) => <SelectItem key={phase} value={phase}>{phase}</SelectItem>)}
            </SelectGroup></SelectContent>
          </Select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field orientation="horizontal">
            <Switch id={`${step.id}-enabled`} checked={step.enabled} onCheckedChange={(enabled) => onUpdate(step.id, { enabled })} />
            <FieldContent><FieldLabel htmlFor={`${step.id}-enabled`}>Enabled</FieldLabel></FieldContent>
          </Field>
          <Field orientation="horizontal" data-disabled={step.phase !== "teardown"}>
            <Switch id={`${step.id}-safe`} checked={step.safeAfterCancellation} disabled={step.phase !== "teardown"} onCheckedChange={(safeAfterCancellation) => onUpdate(step.id, { safeAfterCancellation })} />
            <FieldContent>
              <FieldLabel htmlFor={`${step.id}-safe`}>Safe after cancellation</FieldLabel>
              <FieldDescription>Only available for teardown.</FieldDescription>
            </FieldContent>
          </Field>
        </div>
        <ContractStepFields step={step} contractTestCases={contractTestCases} />
        <PollStepFields step={step} onUpdate={onUpdate} onTogglePoll={onTogglePoll} />
        <TestWorkflowConditionEditor conditions={step.conditions} onChange={(conditions) => onConditions(step.id, conditions)} />
        {!isContract && (
          <TestWorkflowExtractionEditor extractions={step.extractions} onChange={(extractions) => onExtractions(step.id, extractions)} />
        )}
      </CardContent>
    </Card>
  );
}
