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
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { EndpointConfig } from "@/lib/endpoints/types";
import type { ApiTestCase, ApiTestSuite } from "@/lib/testing/types";
import { TestSuiteCasePicker } from "./test-suite-case-picker";
import { useSuiteEditor } from "./test-suite-editor-hook";

export function TestSuiteEditorDialog({
  backendId,
  endpoints,
  testCases,
  suite,
  onOpenChange,
}: {
  backendId: string;
  endpoints: EndpointConfig[];
  testCases: ApiTestCase[];
  suite?: ApiTestSuite;
  onOpenChange: (open: boolean) => void;
}) {
  const editor = useSuiteEditor({
    backendId,
    testCases,
    suite,
    onClose: () => onOpenChange(false),
  });
  const endpointNames = new Map(
    endpoints.map((endpoint) => [endpoint.id, endpoint.name])
  );
  const options = testCases.map((testCase) => ({
    testCase,
    endpointName: endpointNames.get(testCase.endpointId) ?? "Unknown endpoint",
  }));

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{suite ? "Edit test suite" : "Add test suite"}</DialogTitle>
          <DialogDescription>
            Choose reusable cases and arrange their execution order.
          </DialogDescription>
        </DialogHeader>

        <FieldGroup>
          <Field data-invalid={Boolean(editor.errors.name)}>
            <FieldLabel htmlFor="suite-name">Name</FieldLabel>
            <Input
              id="suite-name"
              value={editor.draft.name}
              aria-invalid={Boolean(editor.errors.name)}
              aria-describedby={editor.errors.name ? "suite-name-error" : undefined}
              onChange={(event) => editor.setDraft({
                ...editor.draft,
                name: event.target.value,
              })}
            />
            {editor.errors.name ? (
              <FieldError id="suite-name-error">{editor.errors.name}</FieldError>
            ) : null}
          </Field>
          <Field data-invalid={Boolean(editor.errors.description)}>
            <FieldLabel htmlFor="suite-description">Description</FieldLabel>
            <Textarea
              id="suite-description"
              value={editor.draft.description ?? ""}
              aria-invalid={Boolean(editor.errors.description)}
              aria-describedby={
                editor.errors.description ? "suite-description-error" : undefined
              }
              onChange={(event) => editor.setDraft({
                ...editor.draft,
                description: event.target.value,
              })}
            />
            {editor.errors.description ? (
              <FieldError id="suite-description-error">
                {editor.errors.description}
              </FieldError>
            ) : null}
          </Field>
          <Field orientation="horizontal">
            <Switch
              id="suite-stop-on-failure"
              checked={editor.draft.stopOnFailure}
              onCheckedChange={(stopOnFailure) => editor.setDraft({
                ...editor.draft,
                stopOnFailure,
              })}
            />
            <FieldContent>
              <FieldLabel htmlFor="suite-stop-on-failure">Stop on failure</FieldLabel>
              <FieldDescription>Do not start later cases after a failure.</FieldDescription>
            </FieldContent>
          </Field>
          <TestSuiteCasePicker
            options={options}
            selectedIds={editor.draft.testCaseIds}
            error={editor.errors.testCaseIds}
            onToggle={editor.toggleCase}
            onMove={editor.moveCase}
          />
          {editor.errors.form ? <FieldError>{editor.errors.form}</FieldError> : null}
        </FieldGroup>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={editor.save}>Save suite</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
