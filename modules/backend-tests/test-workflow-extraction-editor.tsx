"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldContent, FieldError, FieldLabel, FieldSet, FieldLegend } from "@/components/ui/field";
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
import type { ExtractionValueType, ResponseExtraction } from "@/lib/testing/extraction";
import { useTestWorkflowExtractions } from "./test-workflow-extraction-hook";

const VALUE_TYPES: ExtractionValueType[] = [
  "string", "number", "integer", "boolean", "object", "array", "null",
];

export function TestWorkflowExtractionEditor({
  extractions,
  onChange,
}: {
  extractions: ResponseExtraction[];
  onChange: (extractions: ResponseExtraction[]) => void;
}) {
  const editor = useTestWorkflowExtractions(extractions, onChange);

  return (
    <FieldSet className="rounded-md border p-3">
      <div className="flex items-center justify-between gap-3">
        <FieldLegend variant="label">Response extractions</FieldLegend>
        <Button type="button" variant="outline" size="sm" onClick={editor.add}>
          <Plus data-icon="inline-start" /> Add extraction
        </Button>
      </div>
      {extractions.map((extraction) => {
        const parsed = editor.validation(extraction);
        return (
          <div key={extraction.id} className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
            <Input
              aria-label="Runtime variable name"
              value={extraction.variable}
              onChange={(event) => editor.update(extraction.id, { variable: event.target.value })}
              placeholder="authToken"
              aria-invalid={!parsed.success || editor.duplicateNames.has(extraction.variable)}
            />
            <Select
              value={extraction.source.kind}
              onValueChange={(kind: "body" | "header") => editor.setSource(extraction.id, kind)}
            >
              <SelectTrigger aria-label={`Source for ${extraction.variable || "extraction"}`}><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup>
                <SelectItem value="body">JSON body path</SelectItem>
                <SelectItem value="header">Response header</SelectItem>
              </SelectGroup></SelectContent>
            </Select>
            <Input
              aria-label={extraction.source.kind === "body" ? "JSON body path" : "Response header name"}
              value={extraction.source.kind === "body" ? extraction.source.path : extraction.source.name}
              onChange={(event) => editor.setSourceValue(extraction, event.target.value)}
              placeholder={extraction.source.kind === "body" ? "data.token" : "authorization"}
              aria-invalid={!parsed.success}
            />
            <Select
              value={extraction.valueType ?? "auto"}
              onValueChange={(value) => editor.setValueType(extraction.id, value)}
            >
              <SelectTrigger aria-label={`Expected type for ${extraction.variable || "extraction"}`}><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup>
                <SelectItem value="auto">Infer type</SelectItem>
                {VALUE_TYPES
                  .filter((value) => extraction.source.kind === "body" || value === "string")
                  .map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
              </SelectGroup></SelectContent>
            </Select>
            <Field orientation="horizontal">
              <Switch id={`${extraction.id}-secret`} checked={extraction.secret ?? false} onCheckedChange={(secret) => editor.update(extraction.id, { secret })} />
              <FieldContent><FieldLabel htmlFor={`${extraction.id}-secret`}>Treat as secret</FieldLabel></FieldContent>
            </Field>
            <Button type="button" variant="ghost" size="sm" className="justify-self-end" onClick={() => editor.remove(extraction.id)}>
              <Trash2 data-icon="inline-start" /> Remove
            </Button>
            {editor.duplicateNames.has(extraction.variable) && (
              <FieldError className="sm:col-span-2">Runtime variable names cannot collide.</FieldError>
            )}
            {!parsed.success && (
              <FieldError className="sm:col-span-2">{parsed.error.issues[0].message}</FieldError>
            )}
          </div>
        );
      })}
    </FieldSet>
  );
}
