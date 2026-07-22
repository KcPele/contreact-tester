"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { FieldSet, FieldLegend } from "@/components/ui/field";
import type { ApiTestCase, WorkflowPhase } from "@/lib/testing/types";
import type { ResponseExtraction } from "@/lib/testing/extraction";
import type { WorkflowCondition } from "@/lib/testing/workflow-conditions";
import type { ApiTestWorkflowStep } from "@/lib/testing/workflow-definitions";
import { TestWorkflowPhaseSection } from "./test-workflow-phase-section";

const PHASES: WorkflowPhase[] = ["setup", "test", "teardown"];

export type TestWorkflowStepHandlers = {
  onUpdate: (id: string, patch: Partial<ApiTestWorkflowStep>) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onExtractions: (id: string, extractions: ResponseExtraction[]) => void;
  onConditions: (id: string, conditions: WorkflowCondition[]) => void;
};

export function TestWorkflowStepList({
  steps,
  testCases,
  onAdd,
  ...handlers
}: {
  steps: ApiTestWorkflowStep[];
  testCases: ApiTestCase[];
  onAdd: () => void;
} & TestWorkflowStepHandlers) {
  return (
    <FieldSet>
      <div className="flex items-center justify-between gap-3">
        <FieldLegend>Ordered workflow steps</FieldLegend>
        <Button type="button" variant="outline" size="sm" onClick={onAdd} disabled={testCases.length === 0}>
          <Plus data-icon="inline-start" /> Add step
        </Button>
      </div>
      {steps.length === 0 && (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No workflow steps</EmptyTitle>
            <EmptyDescription>Add existing test cases as setup, test, or teardown steps.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {PHASES.map((phase) => (
        <TestWorkflowPhaseSection
          key={phase}
          phase={phase}
          steps={steps.filter((step) => step.phase === phase)}
          testCases={testCases}
          {...handlers}
        />
      ))}
    </FieldSet>
  );
}
