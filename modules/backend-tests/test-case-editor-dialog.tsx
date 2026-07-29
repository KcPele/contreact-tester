"use client";

import { useState } from "react";
import { Layers3, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ApiTestCase, RequestVariant } from "@/lib/testing/types";
import { TestCaseAssertionRow } from "./test-case-assertion-row";
import { AssertionTemplateDialog } from "./assertion-template-dialog";
import { useTestCaseEditor } from "./test-case-editor-hook";
import { newAssertion } from "./test-case-editor-model";

export function TestCaseEditorDialog({
  endpointId,
  testCase,
  open,
  onOpenChange,
}: {
  endpointId: string;
  testCase?: ApiTestCase;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [templateOpen, setTemplateOpen] = useState(false);
  const {
    draft,
    setDraft,
    error,
    save,
    updateAssertion,
    removeAssertion,
    addTemplateAssertions,
  } =
    useTestCaseEditor({
      endpointId,
      testCase,
      onClose: () => onOpenChange(false),
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{testCase ? "Edit test case" : "Add test case"}</DialogTitle>
          <DialogDescription>
            Configure the request variant and assertions without writing code.
          </DialogDescription>
        </DialogHeader>

        <FieldGroup>
          <Field data-invalid={Boolean(error)}>
            <FieldLabel htmlFor="test-case-name">Name</FieldLabel>
            <Input
              id="test-case-name"
              value={draft.name}
              aria-invalid={Boolean(error)}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="test-case-description">Description</FieldLabel>
            <Textarea
              id="test-case-description"
              value={draft.description ?? ""}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel>Request variant</FieldLabel>
            <Select
              value={draft.requestVariant}
              onValueChange={(value) => setDraft({
                ...draft,
                requestVariant: value as RequestVariant,
              })}
            >
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="default">Default request</SelectItem>
                  <SelectItem value="without-auth">Without authentication</SelectItem>
                  <SelectItem value="missing-required">Missing required input</SelectItem>
                  <SelectItem value="invalid-types">Invalid input types</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <FieldLabel>Assertions</FieldLabel>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setTemplateOpen(true)}
                >
                  <Layers3 data-icon="inline-start" />
                  Templates
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setDraft({
                    ...draft,
                    assertions: [...draft.assertions, newAssertion()],
                  })}
                >
                  <Plus data-icon="inline-start" />
                  Add assertion
                </Button>
              </div>
            </div>
            <div className="flex flex-col gap-3">
              {draft.assertions.map((assertion, index) => (
                <TestCaseAssertionRow
                  key={assertion.id}
                  assertion={assertion}
                  onChange={(next) => updateAssertion(index, next)}
                  onRemove={() => removeAssertion(index)}
                />
              ))}
            </div>
            {error ? <FieldError>{error}</FieldError> : null}
          </Field>
        </FieldGroup>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save}>Save test case</Button>
        </DialogFooter>
      </DialogContent>
      {templateOpen ? (
        <AssertionTemplateDialog
          namespace={testCase?.id ?? `${endpointId}.draft`}
          open
          onOpenChange={setTemplateOpen}
          onApply={addTemplateAssertions}
        />
      ) : null}
    </Dialog>
  );
}
