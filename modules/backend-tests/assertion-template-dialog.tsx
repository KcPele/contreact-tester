"use client";

import { useState } from "react";
import { Layers3 } from "lucide-react";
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
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  listAssertionTemplates,
  type AssertionTemplateInput,
} from "@/lib/testing/assertion-templates";
import type { DeclarativeApiAssertion } from "@/lib/testing/types";
import {
  initialAssertionTemplateInputs,
  instantiateTemplateForEditor,
} from "./assertion-template-editor-model";

const templates = listAssertionTemplates();
const categories = [...new Set(templates.map(({ category }) => category))];

function title(value: string): string {
  return value.split("-").map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`).join(" ");
}

function TemplateInputField({
  input,
  value,
  onChange,
}: {
  input: AssertionTemplateInput;
  value: string | number | boolean;
  onChange: (value: string | number | boolean) => void;
}) {
  const id = `assertion-template-input-${input.key}`;
  const options = input.options ?? [];
  return (
    <Field>
      <FieldLabel htmlFor={id}>{input.label}</FieldLabel>
      {input.kind === "integer" ? (
        <NumberInput
          id={id}
          min={input.minimum}
          max={input.maximum}
          value={value as number | string}
          onValueChange={(next) => onChange(next ?? "")}
        />
      ) : input.kind === "enum" || input.kind === "value-type" ? (
        <Select value={String(value)} onValueChange={onChange}>
          <SelectTrigger id={id} className="w-full"><SelectValue placeholder={`Choose ${input.label.toLowerCase()}`} /></SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {options.map((option) => <SelectItem key={option} value={option}>{title(option)}</SelectItem>)}
            </SelectGroup>
          </SelectContent>
        </Select>
      ) : (
        <Input
          id={id}
          value={String(value)}
          maxLength={input.maximumLength}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      <FieldDescription>{input.description}</FieldDescription>
    </Field>
  );
}

export function AssertionTemplateDialog({
  namespace,
  open,
  onOpenChange,
  onApply,
}: {
  namespace: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: (assertions: readonly DeclarativeApiAssertion[]) => void;
}) {
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const template = templates.find(({ id }) => id === templateId) ?? templates[0];
  const [inputs, setInputs] = useState<Record<string, string | number | boolean>>(
    () => template ? initialAssertionTemplateInputs(template) : {}
  );
  const [error, setError] = useState<string | null>(null);

  function selectTemplate(id: string) {
    const selected = templates.find((item) => item.id === id);
    if (!selected) return;
    setTemplateId(id);
    setInputs(initialAssertionTemplateInputs(selected));
    setError(null);
  }

  function apply() {
    if (!template) return;
    const result = instantiateTemplateForEditor(namespace, template, inputs);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onApply(result.assertions);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add an assertion template</DialogTitle>
          <DialogDescription>
            Apply a validated backend pattern for envelopes, pagination, caching, CORS, security, observability, cookies, budgets, and more.
          </DialogDescription>
        </DialogHeader>

        <FieldGroup>
          <Field>
            <FieldLabel>Template</FieldLabel>
            <Select value={template?.id} onValueChange={selectTemplate}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Choose a template" /></SelectTrigger>
              <SelectContent>
                {categories.map((category) => (
                  <SelectGroup key={category}>
                    <SelectLabel>{title(category)}</SelectLabel>
                    {templates.filter((item) => item.category === category).map((item) => (
                      <SelectItem key={item.id} value={item.id}>{item.title}</SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
            {template ? <FieldDescription>{template.description}</FieldDescription> : null}
          </Field>

          {template?.inputs.map((input) => (
            <TemplateInputField
              key={input.key}
              input={input}
              value={inputs[input.key] ?? ""}
              onChange={(value) => setInputs((current) => ({ ...current, [input.key]: value }))}
            />
          ))}
          {error ? <FieldError>{error}</FieldError> : null}
        </FieldGroup>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={apply} disabled={!template}>
            <Layers3 data-icon="inline-start" />
            Add template assertion
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
