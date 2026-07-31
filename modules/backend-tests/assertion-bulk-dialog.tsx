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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { ApiTestCase } from "@/lib/testing/types";
import { BULK_EDIT_CHOICES, useAssertionBulkEdit } from "./assertion-bulk-hook";

/**
 * Applies one assertion edit to many cases at once.
 *
 * The preview names every case that will be skipped and why, because the
 * failure mode of a bulk edit is not "it broke something" — it is "it quietly
 * missed two and nobody noticed".
 */
export function AssertionBulkDialog({
  cases,
  open,
  onOpenChange,
}: {
  cases: readonly ApiTestCase[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const bulk = useAssertionBulkEdit(cases);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="p-6 pb-4">
          <DialogTitle>Bulk assertion edit</DialogTitle>
          <DialogDescription>
            Apply one change across several cases. Nothing is written until you confirm.
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[55vh] flex-col gap-4 overflow-y-auto px-6 pb-4">
          <Field>
            <FieldLabel htmlFor="bulk-choice">Edit</FieldLabel>
            <Select
              value={bulk.choiceId}
              onValueChange={(value) => bulk.setChoiceId(value as typeof bulk.choiceId)}
            >
              <SelectTrigger id="bulk-choice">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BULK_EDIT_CHOICES.map((choice) => (
                  <SelectItem key={choice.id} value={choice.id}>
                    {choice.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>{bulk.choice.description}</FieldDescription>
          </Field>

          {bulk.choiceId === "response-time" && (
            <Field>
              <FieldLabel htmlFor="bulk-max-ms">Budget (ms)</FieldLabel>
              <NumberInput
                id="bulk-max-ms"
                min={1}
                max={600_000}
                value={bulk.maxMs}
                onValueChange={(value) => bulk.setMaxMs(value ?? 2_000)}
              />
            </Field>
          )}
          {bulk.choiceId === "content-type" && (
            <Field>
              <FieldLabel htmlFor="bulk-media-type">Media type</FieldLabel>
              <Input
                id="bulk-media-type"
                value={bulk.mediaType}
                onChange={(event) => bulk.setMediaType(event.target.value)}
              />
            </Field>
          )}
          {bulk.choiceId === "status" && (
            <Field>
              <FieldLabel htmlFor="bulk-status">Status</FieldLabel>
              <NumberInput
                id="bulk-status"
                min={100}
                max={599}
                value={bulk.status}
                onValueChange={(value) => bulk.setStatus(value ?? 200)}
              />
            </Field>
          )}

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">Cases ({bulk.selectedCount} selected)</span>
              <Button type="button" size="xs" variant="ghost" onClick={bulk.toggleAll}>
                {bulk.selectedCount === cases.length ? "Clear all" : "Select all"}
              </Button>
            </div>
            <ul className="flex flex-col gap-1 rounded-lg border p-2">
              {cases.map((testCase) => (
                <li key={testCase.id} className="flex items-center justify-between gap-2 px-1 py-1">
                  <span className="min-w-0 truncate text-sm">{testCase.name}</span>
                  <Switch
                    size="sm"
                    checked={bulk.selectedIds.has(testCase.id)}
                    onCheckedChange={() => bulk.toggle(testCase.id)}
                    aria-label={`Select ${testCase.name}`}
                  />
                </li>
              ))}
            </ul>
          </div>

          {bulk.preview?.ok && (
            <div className="rounded-lg border p-3">
              <p className="text-sm font-medium">
                {bulk.description} — {bulk.preview.changedCases} case(s) will change
              </p>
              {bulk.skipped.length > 0 && (
                <ul className="mt-2 flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">
                  {bulk.skipped.slice(0, 8).map((outcome) => (
                    <li key={outcome.testCaseId}>
                      {outcome.testCaseName}: {outcome.reason ?? "no change needed"}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {bulk.preview && !bulk.preview.ok && (
            <p className="text-sm text-destructive">
              {bulk.preview.errors[0]?.message ?? "That edit is not valid."}
            </p>
          )}
        </div>

        <DialogFooter className="flex-wrap gap-2 border-t p-6">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={bulk.selectedCount === 0}
            onClick={() => {
              if (bulk.apply()) onOpenChange(false);
            }}
          >
            Apply to {bulk.selectedCount} case{bulk.selectedCount === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
