"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { AnyAssertionKind } from "@/lib/testing/types";
import {
  ASSERTION_EDITOR_CATALOGUE,
  ASSERTION_GROUPS,
  assertionConfig,
  assertionKindsForGroup,
  createDeclarativeAssertion,
} from "./assertion-editor-catalogue";
import { AssertionEditorFieldControl } from "./assertion-editor-field";
import { updateAssertionConfig } from "./assertion-editor-value";
import type { EditableAssertion } from "./test-case-editor-model";

function isVisible(
  field: (typeof ASSERTION_EDITOR_CATALOGUE)[AnyAssertionKind]["fields"][number],
  config: Record<string, unknown>
): boolean {
  if (!field.visibleWhen) return true;
  if ("equals" in field.visibleWhen) {
    return config[field.visibleWhen.key] === field.visibleWhen.equals;
  }
  return config[field.visibleWhen.key] !== field.visibleWhen.notEquals;
}

export function TestCaseAssertionRow({
  assertion,
  onChange,
  onRemove,
}: {
  assertion: EditableAssertion;
  onChange: (assertion: EditableAssertion) => void;
  onRemove: () => void;
}) {
  const definition = ASSERTION_EDITOR_CATALOGUE[assertion.kind];
  const config = assertionConfig(assertion);

  function changeKind(kind: AnyAssertionKind) {
    const replacement = createDeclarativeAssertion(kind);
    onChange({ ...replacement, id: assertion.id, enabled: assertion.enabled } as EditableAssertion);
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-3">
        <Field orientation="horizontal">
          <Switch
            aria-label={`Enable ${assertion.label || "assertion"}`}
            checked={assertion.enabled}
            onCheckedChange={(enabled) => onChange({ ...assertion, enabled })}
          />
          <FieldLabel>Enabled</FieldLabel>
        </Field>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Remove ${assertion.label || "assertion"}`}
          onClick={onRemove}
        >
          <Trash2 />
        </Button>
      </div>

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`assertion-label-${assertion.id}`}>Label</FieldLabel>
          <Input
            id={`assertion-label-${assertion.id}`}
            value={assertion.label}
            onChange={(event) => onChange({ ...assertion, label: event.target.value })}
          />
        </Field>

        <Field>
          <FieldLabel>Assertion</FieldLabel>
          <Select value={assertion.kind} onValueChange={(kind) => changeKind(kind as AnyAssertionKind)}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {ASSERTION_GROUPS.map((group) => (
                <SelectGroup key={group}>
                  <SelectLabel>{group}</SelectLabel>
                  {assertionKindsForGroup(group).map((kind) => (
                    <SelectItem key={kind} value={kind}>
                      {ASSERTION_EDITOR_CATALOGUE[kind].label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </Field>

        {definition.fields.filter((field) => isVisible(field, config)).map((field) => (
          <AssertionEditorFieldControl
            key={field.key}
            assertionId={assertion.id}
            field={field}
            value={config[field.key]}
            onChange={(value) => onChange({
              ...assertion,
              config: updateAssertionConfig(assertion.kind, config, field.key, value),
            })}
          />
        ))}
      </FieldGroup>
    </div>
  );
}
