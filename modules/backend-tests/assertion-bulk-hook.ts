"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import {
  applyBulkAssertionEdit,
  describeBulkEdit,
  type BulkAssertionEdit,
  type BulkCaseOutcome,
} from "@/lib/testing/assertion-bulk";
import type { ApiTestCase, DeclarativeApiAssertion } from "@/lib/testing/types";

/**
 * One assertion edit across a selection of cases.
 *
 * The preview is computed from the same function that performs the write, so
 * what the dialog promises and what the store receives cannot diverge. Nothing
 * is written until the preview is confirmed.
 */

export type BulkEditKind = "response-time" | "content-type" | "status" | "remove-response-time";

export type BulkEditChoice = {
  id: BulkEditKind;
  label: string;
  description: string;
  build: (input: { maxMs: number; mediaType: string; status: number }) => BulkAssertionEdit;
};

const template = (
  kind: DeclarativeApiAssertion["kind"],
  label: string,
  config: unknown
): DeclarativeApiAssertion =>
  ({ id: "bulk-template", kind, label, enabled: true, config }) as DeclarativeApiAssertion;

export const BULK_EDIT_CHOICES: BulkEditChoice[] = [
  {
    id: "response-time",
    label: "Add a response-time budget",
    description: "Skips a case that already has one, so an existing tighter budget is not loosened.",
    build: ({ maxMs }) => ({
      kind: "add",
      assertion: template("response-time-under", `Responds under ${maxMs}ms`, { maxMs }),
      skipWhenKindPresent: true,
    }),
  },
  {
    id: "content-type",
    label: "Add a content-type assertion",
    description: "A response that silently changes media type breaks every consumer parsing it.",
    build: ({ mediaType }) => ({
      kind: "add",
      assertion: template("content-type", `Content type is ${mediaType}`, { mediaType }),
      skipWhenKindPresent: true,
    }),
  },
  {
    id: "status",
    label: "Rewrite every status assertion",
    description: "Use after an intentional status change. Cases without one are left alone.",
    build: ({ status }) => ({
      kind: "replace-config",
      assertionKind: "status-equals",
      config: { status },
    }),
  },
  {
    id: "remove-response-time",
    label: "Remove every response-time budget",
    description: "Use when latency budgets belong on the run instead of on each case.",
    build: () => ({ kind: "remove-kind", assertionKind: "response-time-under" }),
  },
];

export function useAssertionBulkEdit(cases: readonly ApiTestCase[]) {
  const updateTestCase = useApiTestsStore((state) => state.updateTestCase);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [choiceId, setChoiceId] = useState<BulkEditKind>("response-time");
  const [maxMs, setMaxMs] = useState(2_000);
  const [mediaType, setMediaType] = useState("application/json");
  const [status, setStatus] = useState(200);

  const choice = BULK_EDIT_CHOICES.find((entry) => entry.id === choiceId) ?? BULK_EDIT_CHOICES[0];
  const selected = cases.filter((testCase) => selectedIds.has(testCase.id));
  const edit = useMemo(
    () => choice.build({ maxMs, mediaType, status }),
    [choice, maxMs, mediaType, status]
  );

  const preview = useMemo(() => {
    if (selected.length === 0) return undefined;
    return applyBulkAssertionEdit(selected, edit, { now: "preview" });
  }, [edit, selected]);

  const toggle = (id: string) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAll = () =>
    setSelectedIds((current) =>
      current.size === cases.length ? new Set() : new Set(cases.map((entry) => entry.id))
    );

  const apply = (): boolean => {
    const result = applyBulkAssertionEdit(selected, edit);
    if (!result.ok) {
      toast.error(result.errors[0]?.message ?? "That edit is not valid.");
      return false;
    }
    if (result.changedCases === 0) {
      toast.info("Nothing changed — every selected case already matched.");
      return false;
    }
    for (const [index, outcome] of result.outcomes.entries()) {
      if (outcome.changed) {
        updateTestCase(outcome.testCaseId, { assertions: result.cases[index].assertions });
      }
    }
    toast.success(
      `${describeBulkEdit(edit)} on ${result.changedCases} case${result.changedCases === 1 ? "" : "s"}`
    );
    setSelectedIds(new Set());
    return true;
  };

  return {
    choice,
    choiceId,
    setChoiceId,
    maxMs,
    setMaxMs,
    mediaType,
    setMediaType,
    status,
    setStatus,
    selectedIds,
    selectedCount: selected.length,
    toggle,
    toggleAll,
    preview,
    skipped: (preview?.ok ? preview.outcomes : []).filter(
      (outcome: BulkCaseOutcome) => !outcome.changed
    ),
    description: describeBulkEdit(edit),
    apply,
  };
}
