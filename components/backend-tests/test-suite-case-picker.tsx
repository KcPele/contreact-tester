"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import type { ApiTestCase } from "@/lib/testing/types";

export type SuiteCaseOption = {
  testCase: ApiTestCase;
  endpointName: string;
};

export function TestSuiteCasePicker({
  options,
  selectedIds,
  onToggle,
  onMove,
  error,
}: {
  options: SuiteCaseOption[];
  selectedIds: string[];
  onToggle: (testCaseId: string, selected: boolean) => void;
  onMove: (testCaseId: string, offset: number) => void;
  error?: string;
}) {
  const optionById = new Map(options.map((option) => [option.testCase.id, option]));
  const ordered = [
    ...selectedIds.flatMap((id) => optionById.get(id) ?? []),
    ...options.filter((option) => !selectedIds.includes(option.testCase.id)),
  ];

  return (
    <FieldSet
      data-invalid={Boolean(error)}
      aria-invalid={Boolean(error)}
      aria-describedby={error ? "suite-cases-error" : undefined}
    >
      <FieldLegend>Ordered test cases</FieldLegend>
      <FieldDescription>
        Selected cases run from top to bottom. Use the arrow buttons to change order.
      </FieldDescription>
      {options.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No test cases available</EmptyTitle>
            <EmptyDescription>
              Generate or add cases for this backend before editing the suite.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
      <ScrollArea className="h-80 pr-3">
        <div className="flex flex-col gap-2">
          {ordered.map(({ testCase, endpointName }) => {
            const selectedIndex = selectedIds.indexOf(testCase.id);
            const selected = selectedIndex !== -1;
            return (
              <Field key={testCase.id} orientation="horizontal" className="rounded-lg border p-3">
                <Switch
                  id={`suite-case-${testCase.id}`}
                  checked={selected}
                  onCheckedChange={(checked) => onToggle(testCase.id, checked)}
                />
                <FieldContent>
                  <FieldLabel htmlFor={`suite-case-${testCase.id}`}>
                    {selected ? `${selectedIndex + 1}. ` : ""}{testCase.name}
                  </FieldLabel>
                  <FieldDescription className="flex flex-wrap gap-1">
                    <Badge variant="outline">{endpointName}</Badge>
                    {!testCase.enabled ? <Badge variant="secondary">disabled</Badge> : null}
                  </FieldDescription>
                </FieldContent>
                {selected ? (
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label={`Move ${testCase.name} up`}
                      disabled={selectedIndex === 0}
                      onClick={() => onMove(testCase.id, -1)}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label={`Move ${testCase.name} down`}
                      disabled={selectedIndex === selectedIds.length - 1}
                      onClick={() => onMove(testCase.id, 1)}
                    >
                      <ArrowDown />
                    </Button>
                  </div>
                ) : null}
              </Field>
            );
          })}
        </div>
      </ScrollArea>
      )}
      {error ? <FieldError id="suite-cases-error">{error}</FieldError> : null}
    </FieldSet>
  );
}
