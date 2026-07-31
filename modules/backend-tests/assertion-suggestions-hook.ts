"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useTestRunsStore } from "@/lib/stores/test-runs-store";
import { suggestAssertions } from "@/lib/testing/assertion-suggestions";
import type { ApiTestCase, TestResponseRecord } from "@/lib/testing/types";

/**
 * Suggestions read from the most recent response this case actually received.
 *
 * Suggesting from the spec would repeat what generation already did. The point
 * of this list is the gap between what the API documents and what it returns,
 * which only a real response can show.
 */
export function useAssertionSuggestions(testCase: ApiTestCase) {
  const runs = useTestRunsStore((state) => state.runs);
  const updateTestCase = useApiTestsStore((state) => state.updateTestCase);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const observed = useMemo<
    { response: TestResponseRecord; runName: string; at: string } | undefined
  >(
    () =>
      runs.flatMap((run) => {
        const result = run.results.find(
          (entry) => entry.testCaseId === testCase.id && entry.response
        );
        return result?.response
          ? [{ response: result.response, runName: run.name, at: result.completedAt }]
          : [];
      })[0],
    [runs, testCase.id]
  );

  const suggestions = useMemo(
    () =>
      observed
        ? suggestAssertions({
            response: observed.response,
            existing: testCase.assertions,
            seed: testCase.id,
          })
        : [],
    [observed, testCase.assertions, testCase.id]
  );

  const selectable = suggestions.filter((suggestion) => !suggestion.alreadyPresent);

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectAll = () =>
    setSelected((current) =>
      current.size === selectable.length
        ? new Set()
        : new Set(selectable.map((suggestion) => suggestion.id))
    );

  const apply = () => {
    const chosen = selectable.filter((suggestion) => selected.has(suggestion.id));
    if (chosen.length === 0) return false;
    updateTestCase(testCase.id, {
      assertions: [...testCase.assertions, ...chosen.map((suggestion) => suggestion.assertion)],
    });
    toast.success(
      `Added ${chosen.length} assertion${chosen.length === 1 ? "" : "s"} to “${testCase.name}”`
    );
    setSelected(new Set());
    return true;
  };

  return { observed, suggestions, selectable, selected, toggle, selectAll, apply };
}
