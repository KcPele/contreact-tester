"use client";

import type { ApiTestCase, WorkflowPhase } from "@/lib/testing/types";
import type { ContractTestCase } from "@/lib/testing/contract-types";
import type { ApiTestWorkflowStep } from "@/lib/testing/workflow-definitions";
import { TestWorkflowStepCard } from "./test-workflow-step-card";
import type { TestWorkflowStepHandlers } from "./test-workflow-step-list";

export function TestWorkflowPhaseSection({
  phase,
  steps,
  testCases,
  contractTestCases,
  ...handlers
}: {
  phase: WorkflowPhase;
  steps: ApiTestWorkflowStep[];
  testCases: ApiTestCase[];
  contractTestCases: readonly ContractTestCase[];
} & TestWorkflowStepHandlers) {
  if (steps.length === 0) return null;
  return (
    <section className="flex flex-col gap-3" aria-labelledby={`workflow-phase-${phase}`}>
      <h3 id={`workflow-phase-${phase}`} className="text-sm font-medium capitalize">{phase}</h3>
      {steps.map((step, index) => (
        <TestWorkflowStepCard
          key={step.id}
          step={step}
          phaseIndex={index}
          phaseCount={steps.length}
          testCases={testCases}
          contractTestCases={contractTestCases}
          {...handlers}
        />
      ))}
    </section>
  );
}
