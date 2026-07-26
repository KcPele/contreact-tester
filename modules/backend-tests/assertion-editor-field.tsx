"use client";

import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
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
import type { AssertionEditorField } from "./assertion-editor-catalogue";
import { assertionFieldText, parseAssertionField } from "./assertion-editor-value";

const SELECT_OPTIONS = {
  "body-type": ["string", "number", "integer", "boolean", "object", "array", "null"],
  "cookie-attribute": ["secure", "httponly", "samesite", "path", "domain", "expires", "max-age"],
  "payload-operator": ["lt", "lte", "gt", "gte", "between"],
  "regex-flags": ["", "i", "m", "u", "im", "iu", "mu", "imu"],
  "status-class": ["1", "2", "3", "4", "5"],
} as const;

function selectLabel(input: keyof typeof SELECT_OPTIONS, value: string): string {
  if (input === "status-class") return `${value}xx`;
  if (input === "regex-flags" && value === "") return "No flags";
  return value;
}

export function AssertionEditorFieldControl({
  assertionId,
  field,
  value,
  onChange,
}: {
  assertionId: string;
  field: AssertionEditorField;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const id = `assertion-${assertionId}-${field.key}`;

  if (field.input === "boolean") {
    return (
      <Field orientation="horizontal">
        <Switch id={id} checked={value === true} onCheckedChange={onChange} />
        <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
      </Field>
    );
  }

  if (field.input in SELECT_OPTIONS) {
    const input = field.input as keyof typeof SELECT_OPTIONS;
    const text = String(value ?? "");
    const selectValue = input === "regex-flags" && text === "" ? "__none__" : text;
    return (
      <Field>
        <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
        <Select
          value={selectValue}
          onValueChange={(next) => onChange(
            input === "status-class" ? Number(next) : next === "__none__" ? "" : next
          )}
        >
          <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {SELECT_OPTIONS[input].map((option) => (
                <SelectItem key={option || "none"} value={option || "__none__"}>
                  {selectLabel(input, option)}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
    );
  }

  if (field.input === "number") {
    return (
      <Field>
        <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
        <NumberInput
          id={id}
          value={typeof value === "number" ? value : ""}
          onValueChange={onChange}
        />
      </Field>
    );
  }

  const text = assertionFieldText(field.input, value);
  const Control = field.input === "json" ? Textarea : Input;
  return (
    <Field>
      <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
      <Control
        id={id}
        value={text}
        placeholder={field.placeholder}
        className={field.input === "json" ? "min-h-24 font-mono text-xs" : undefined}
        onChange={(event) => onChange(parseAssertionField(field.input, event.target.value))}
      />
    </Field>
  );
}
