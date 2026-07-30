"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { ApiTestCase, ApiTestDataTable, ApiTestEnvironment } from "@/lib/testing/types";
import type { ApiTestWorkflowDefinition } from "@/lib/testing/workflow-definitions";
import type { WorkflowReferenceCatalog } from "@/lib/testing/workflow-definitions";
import { useTestWorkflowEditor } from "./test-workflow-editor-hook";
import { TestWorkflowStepList } from "./test-workflow-step-list";

const NONE = "__none__";

export function TestWorkflowEditorDialog({
  backendId,
  workflow,
  testCases,
  environments,
  dataTables,
  activeEnvironmentId,
  catalog,
  onOpenChange,
}: {
  backendId: string;
  workflow: ApiTestWorkflowDefinition | null;
  testCases: ApiTestCase[];
  environments: ApiTestEnvironment[];
  dataTables: ApiTestDataTable[];
  activeEnvironmentId?: string;
  catalog: WorkflowReferenceCatalog;
  onOpenChange: (open: boolean) => void;
}) {
  const editor = useTestWorkflowEditor({
    backendId,
    workflow,
    testCases,
    environments,
    dataTables,
    activeEnvironmentId,
    catalog,
    onSaved: () => onOpenChange(false),
  });
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{workflow ? "Edit workflow" : "Add workflow"}</DialogTitle>
          <DialogDescription>Compose setup, test, and teardown cases without adding executable code.</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={editor.errors.length > 0}>
              <FieldLabel htmlFor="workflow-name">Name</FieldLabel>
              <Input id="workflow-name" value={editor.draft.name} onChange={(event) => editor.setField("name", event.target.value)} aria-invalid={editor.errors.length > 0} />
            </Field>
            <Field>
              <FieldLabel htmlFor="workflow-description">Description</FieldLabel>
              <Textarea id="workflow-description" value={editor.draft.description ?? ""} onChange={(event) => editor.setField("description", event.target.value)} rows={2} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel>Environment</FieldLabel>
              <Select value={editor.draft.environmentId ?? NONE} onValueChange={(value) => editor.setField("environmentId", value === NONE ? undefined : value)}>
                <SelectTrigger aria-label="Workflow environment"><SelectValue /></SelectTrigger>
                <SelectContent><SelectGroup>
                  <SelectItem value={NONE}>Use active environment</SelectItem>
                  {environments.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
                </SelectGroup></SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Data table</FieldLabel>
              <Select value={editor.draft.dataTableId ?? NONE} onValueChange={(value) => editor.setField("dataTableId", value === NONE ? undefined : value)}>
                <SelectTrigger aria-label="Workflow data table"><SelectValue /></SelectTrigger>
                <SelectContent><SelectGroup>
                  <SelectItem value={NONE}>No data table</SelectItem>
                  {dataTables.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
                </SelectGroup></SelectContent>
              </Select>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field orientation="horizontal">
              <Switch id="workflow-enabled" checked={editor.draft.enabled} onCheckedChange={(enabled) => editor.setField("enabled", enabled)} />
              <FieldContent><FieldLabel htmlFor="workflow-enabled">Enabled</FieldLabel></FieldContent>
            </Field>
            <Field orientation="horizontal">
              <Switch id="workflow-stop" checked={editor.draft.stopOnFailure} onCheckedChange={(stopOnFailure) => editor.setField("stopOnFailure", stopOnFailure)} />
              <FieldContent>
                <FieldLabel htmlFor="workflow-stop">Stop tests on failure</FieldLabel>
                <FieldDescription>Teardown behavior remains phase-aware.</FieldDescription>
              </FieldContent>
            </Field>
          </div>
          <TestWorkflowStepList
            steps={editor.draft.steps}
            testCases={testCases}
            contractTestCases={editor.contractTestCases}
            onAdd={editor.addStep}
            onAddContract={editor.addContractStep}
            onUpdate={editor.updateStep}
            onRemove={editor.removeStep}
            onMove={editor.moveStep}
            onExtractions={editor.updateExtractions}
            onConditions={editor.updateConditions}
            onTogglePoll={editor.togglePoll}
          />
          <FieldError errors={editor.errors.map((message) => ({ message }))} />
        </FieldGroup>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" onClick={editor.save}>Save workflow</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
