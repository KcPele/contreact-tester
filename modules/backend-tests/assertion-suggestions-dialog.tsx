"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { COVERAGE_DIMENSION_LABELS } from "@/lib/testing/coverage-taxonomy";
import type { ApiTestCase } from "@/lib/testing/types";
import { useAssertionSuggestions } from "./assertion-suggestions-hook";

/**
 * Assertions proposed from the last observed response.
 *
 * Each row states which coverage dimension it would close, so the list reads as
 * "what is missing" rather than "what is easy to add". Suggestions already on
 * the case are shown but not selectable, because seeing that something is
 * covered is as useful as being offered it again is annoying.
 */
export function AssertionSuggestionsDialog({
  testCase,
  open,
  onOpenChange,
}: {
  testCase: ApiTestCase;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const suggestions = useAssertionSuggestions(testCase);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="p-6 pb-4">
          <DialogTitle>Suggested assertions</DialogTitle>
          <DialogDescription>
            {suggestions.observed
              ? `Read from the response this case received in “${suggestions.observed.runName}”.`
              : "Run this case once so there is a real response to read."}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[55vh] overflow-y-auto px-6">
          {suggestions.suggestions.length === 0 ? (
            <p className="pb-6 text-sm text-muted-foreground">
              Nothing to suggest yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-2 pb-4">
              {suggestions.suggestions.map((suggestion) => (
                <li
                  key={suggestion.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium">
                        {suggestion.assertion.label}
                      </span>
                      {suggestion.dimension ? (
                        <Badge variant="outline">
                          {COVERAGE_DIMENSION_LABELS[suggestion.dimension]}
                        </Badge>
                      ) : null}
                      {suggestion.alreadyPresent ? (
                        <Badge variant="secondary">Already asserted</Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{suggestion.reason}</p>
                  </div>
                  <Switch
                    size="sm"
                    disabled={suggestion.alreadyPresent}
                    checked={suggestions.selected.has(suggestion.id)}
                    onCheckedChange={() => suggestions.toggle(suggestion.id)}
                    aria-label={`Add ${suggestion.assertion.label}`}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>

        <DialogFooter className="flex-wrap gap-2 border-t p-6">
          <Button
            type="button"
            variant="ghost"
            disabled={suggestions.selectable.length === 0}
            onClick={suggestions.selectAll}
          >
            {suggestions.selected.size === suggestions.selectable.length
              ? "Clear selection"
              : `Select all ${suggestions.selectable.length}`}
          </Button>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={suggestions.selected.size === 0}
            onClick={() => {
              if (suggestions.apply()) onOpenChange(false);
            }}
          >
            Add {suggestions.selected.size || ""} assertion
            {suggestions.selected.size === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
