"use client";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import type { ApiTestCase } from "@/lib/testing/types";

export function TestSuiteCaseSelection({
  testCases,
  selectedIds,
  onToggle,
  onSelectAll,
  onClear,
}: {
  testCases: ApiTestCase[];
  selectedIds: string[];
  onToggle: (id: string, selected: boolean) => void;
  onSelectAll: () => void;
  onClear: () => void;
}) {
  return (
    <FieldSet>
      <FieldLegend>Cases to enable or disable</FieldLegend>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="xs" onClick={onSelectAll}>
          Select all
        </Button>
        <Button type="button" variant="ghost" size="xs" onClick={onClear}>
          Clear
        </Button>
      </div>
      {testCases.length === 0 ? (
        <FieldDescription>Generate cases before using bulk state actions.</FieldDescription>
      ) : (
        <ScrollArea className="h-48 pr-3">
          <div className="flex flex-col gap-2">
            {testCases.map((testCase) => (
              <Field key={testCase.id} orientation="horizontal" className="rounded-lg border p-3">
                <Switch
                  id={`bulk-case-${testCase.id}`}
                  checked={selectedIds.includes(testCase.id)}
                  onCheckedChange={(selected) => onToggle(testCase.id, selected)}
                />
                <FieldContent>
                  <FieldLabel htmlFor={`bulk-case-${testCase.id}`}>{testCase.name}</FieldLabel>
                  <FieldDescription>{testCase.enabled ? "enabled" : "disabled"}</FieldDescription>
                </FieldContent>
              </Field>
            ))}
          </div>
        </ScrollArea>
      )}
    </FieldSet>
  );
}
