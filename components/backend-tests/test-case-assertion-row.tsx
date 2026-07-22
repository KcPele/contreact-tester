"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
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
import type { ApiAssertion, AssertionKind } from "@/lib/testing/types";
import {
  ASSERTION_CONFIG,
  ASSERTION_KINDS,
  changeAssertionKind,
  expectedText,
  parseExpected,
} from "./test-case-assertion-model";

export function TestCaseAssertionRow({
  assertion,
  onChange,
  onRemove,
}: {
  assertion: ApiAssertion;
  onChange: (assertion: ApiAssertion) => void;
  onRemove: () => void;
}) {
  const config = ASSERTION_CONFIG[assertion.kind];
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
        <Select
          value={assertion.kind}
          onValueChange={(kind) => onChange(
            changeAssertionKind(assertion, kind as AssertionKind)
          )}
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {ASSERTION_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {ASSERTION_CONFIG[kind].label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>

      {config.pathLabel ? (
        <Field>
          <FieldLabel htmlFor={`assertion-path-${assertion.id}`}>
            {config.pathLabel}
          </FieldLabel>
          <Input
            id={`assertion-path-${assertion.id}`}
            value={assertion.path ?? ""}
            placeholder={config.pathPlaceholder}
            onChange={(event) => onChange({ ...assertion, path: event.target.value })}
          />
        </Field>
      ) : null}

      {config.expectedInput !== "none" ? (
        <Field>
          <FieldLabel htmlFor={`assertion-expected-${assertion.id}`}>Expected</FieldLabel>
          <Input
            id={`assertion-expected-${assertion.id}`}
            value={expectedText(assertion)}
            placeholder={config.expectedPlaceholder}
            onChange={(event) => onChange({
              ...assertion,
              expected: parseExpected(assertion.kind, event.target.value),
            })}
          />
        </Field>
      ) : null}
    </div>
  );
}
