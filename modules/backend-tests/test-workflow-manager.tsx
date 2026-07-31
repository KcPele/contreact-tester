"use client";

import { Plus, Repeat, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ArazzoTransferPanel } from "./arazzo-transfer-panel";
import { useArazzoTransfer } from "./arazzo-transfer-hook";
import { StatefulSequenceDialog } from "./stateful-sequence-dialog";
import { useStatefulSequences } from "./stateful-sequence-hook";
import { TestWorkflowCard } from "./test-workflow-card";
import { TestWorkflowEditorDialog } from "./test-workflow-editor-dialog";
import { useTestWorkflowManager } from "./test-workflow-manager-hook";
import type { ApiTestExecution } from "./hooks/use-api-test-execution";

/** Cohesive workflow-authoring entry point for placement beneath Suites. */
export function TestWorkflowManager({
  backendId,
  execution,
}: {
  backendId: string;
  execution: ApiTestExecution;
}) {
  const manager = useTestWorkflowManager(backendId);
  const sequences = useStatefulSequences(backendId, manager.catalog);
  const arazzo = useArazzoTransfer(backendId);
  const environmentNames = new Map(manager.environments.map((item) => [item.id, item.name]));
  const dataTableNames = new Map(manager.dataTables.map((item) => [item.id, item.name]));
  return (
    <section className="flex flex-col gap-4" aria-labelledby="workflow-manager-heading">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 id="workflow-manager-heading" className="text-xl font-semibold">Workflows</h2>
          <p className="text-sm text-muted-foreground">Reuse ordered setup, test, and teardown definitions for this backend.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => sequences.setOpen(true)}>
            <Repeat data-icon="inline-start" /> Lifecycle sequences
          </Button>
          <Button type="button" onClick={() => manager.openEditor(null)}>
            <Plus data-icon="inline-start" /> Add workflow
          </Button>
        </div>
      </div>
      <ArazzoTransferPanel backendId={backendId} />

      {manager.workflows.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Workflow /></EmptyMedia>
            <EmptyTitle>No workflows yet</EmptyTitle>
            <EmptyDescription>Compose existing test cases into reusable phase-aware automation.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {manager.workflows.map((workflow) => (
            <TestWorkflowCard
              key={workflow.id}
              workflow={workflow}
              environmentName={workflow.environmentId ? environmentNames.get(workflow.environmentId) : undefined}
              dataTableName={workflow.dataTableId ? dataTableNames.get(workflow.dataTableId) : undefined}
              onEdit={() => manager.openEditor(workflow)}
              onDuplicate={() => manager.duplicate(workflow.id)}
              onExportArazzo={() => arazzo.exportWorkflow(workflow)}
              onDelete={() => manager.remove(workflow.id)}
              onToggle={(enabled) => manager.toggle(workflow.id, enabled)}
              onRun={() => execution.runWorkflow(workflow)}
              isRunning={execution.isRunning}
            />
          ))}
        </div>
      )}
      {manager.editorOpen && (
        <TestWorkflowEditorDialog
          backendId={backendId}
          workflow={manager.editing}
          testCases={manager.testCases}
          environments={manager.environments}
          dataTables={manager.dataTables}
          activeEnvironmentId={manager.activeEnvironmentId}
          catalog={manager.catalog}
          onOpenChange={manager.setEditorOpen}
        />
      )}
      <StatefulSequenceDialog
        open={sequences.open}
        onOpenChange={sequences.setOpen}
        plans={sequences.plans}
        skipped={sequences.skipped}
        creating={sequences.creating}
        describe={sequences.describe}
        onCreate={sequences.create}
      />
    </section>
  );
}
