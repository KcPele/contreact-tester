"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type {
  ContractAssertion,
  ContractAssertionKind,
} from "@/lib/testing/contract-types";
import {
  CONTRACT_ASSERTION_CATALOGUE,
  type ContractAssertionEditorField,
} from "./assertion-catalogue";
import {
  buildContractAssertion,
  fieldValuesFromConfig,
  type AssertionFieldValues,
} from "./utils/assertion-config";

type ContractAssertionFormProps = {
  kind: ContractAssertionKind;
  editing?: ContractAssertion;
  onSave: (assertion: ContractAssertion) => void;
  onCancel: () => void;
};

/** Generic config form driven by the assertion catalogue definition. */
export function ContractAssertionForm({
  kind,
  editing,
  onSave,
  onCancel,
}: ContractAssertionFormProps) {
  const definition = CONTRACT_ASSERTION_CATALOGUE[kind];
  const [label, setLabel] = useState(editing?.label ?? definition.label);
  const [values, setValues] = useState<AssertionFieldValues>(() =>
    fieldValuesFromConfig(kind, editing?.config as Record<string, unknown> | undefined)
  );
  const [error, setError] = useState<string | null>(null);

  function setValue(key: string, value: string | boolean) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function handleSave() {
    const result = buildContractAssertion(kind, label.trim() || definition.label, values, editing?.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSave(result.assertion);
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border bg-muted/40 p-3">
      <Field>
        <FieldLabel htmlFor={`assertion-label-${kind}`}>Label</FieldLabel>
        <Input
          id={`assertion-label-${kind}`}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          maxLength={120}
        />
      </Field>
      {definition.fields.map((field) => (
        <AssertionField
          key={field.key}
          field={field}
          value={values[field.key]}
          onChange={(value) => setValue(field.key, value)}
        />
      ))}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={handleSave}>
          {editing ? "Update assertion" : "Add assertion"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function AssertionField({
  field,
  value,
  onChange,
}: {
  field: ContractAssertionEditorField;
  value: string | boolean | undefined;
  onChange: (value: string | boolean) => void;
}) {
  const id = `assertion-field-${field.key}`;

  if (field.input === "boolean") {
    return (
      <div className="flex items-center gap-2">
        <Switch
          id={id}
          checked={value === true}
          onCheckedChange={onChange}
        />
        <FieldLabel htmlFor={id} className="font-normal">
          {field.label}
        </FieldLabel>
      </div>
    );
  }

  if (field.input === "select" || field.input === "target-kind") {
    const options = field.input === "target-kind"
      ? [
          { value: "return-value", label: "A view function's return value" },
          { value: "native-balance", label: "An address's native balance" },
        ]
      : field.options ?? [];
    return (
      <Field>
        <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
        <Select value={String(value ?? "")} onValueChange={onChange}>
          <SelectTrigger id={id}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    );
  }

  return (
    <Field>
      <FieldLabel htmlFor={id}>
        {field.label}
        {field.optional ? (
          <span className="ml-1 text-xs text-muted-foreground">(optional)</span>
        ) : null}
      </FieldLabel>
      <Input
        id={id}
        className="font-mono text-xs"
        placeholder={field.placeholder}
        value={String(value ?? "")}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}
