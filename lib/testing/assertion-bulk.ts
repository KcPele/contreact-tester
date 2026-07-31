import { stableHash } from "@/lib/swagger/hash";
import { normalizeAssertion } from "./assertion-normalization";
import { canonicalStringify } from "./project-manifest/canonical";
import type {
  AnyApiAssertion,
  AnyAssertionKind,
  ApiTestCase,
  DeclarativeApiAssertion,
  JsonValue,
} from "./types";

/**
 * One edit applied across many cases.
 *
 * Adding a response-time budget to forty cases one at a time is how a budget
 * ends up on thirty-eight of them. Bulk edits make the change atomic and
 * reportable: every case is told what happened to it, including the ones that
 * were left alone and why.
 *
 * Every edit is validated once before anything is written, so a bad assertion
 * cannot leave half a selection changed.
 */

export type BulkAssertionEdit =
  | { kind: "add"; assertion: AnyApiAssertion; skipWhenKindPresent?: boolean }
  | { kind: "remove-kind"; assertionKind: AnyAssertionKind }
  | { kind: "set-enabled"; assertionKind: AnyAssertionKind; enabled: boolean }
  | { kind: "replace-config"; assertionKind: AnyAssertionKind; config: unknown };

export type BulkCaseOutcome = {
  testCaseId: string;
  testCaseName: string;
  changed: boolean;
  /** Assertions added, removed, or rewritten on this case. */
  affected: number;
  reason?: string;
};

export type BulkAssertionResult =
  | {
      ok: true;
      cases: ApiTestCase[];
      outcomes: BulkCaseOutcome[];
      changedCases: number;
      affectedAssertions: number;
    }
  | { ok: false; errors: Array<{ path: string; message: string }> };

function assertionId(testCaseId: string, kind: string, config: unknown): string {
  return `assertion-${stableHash(`${testCaseId}:${kind}:${canonicalStringify(config as JsonValue)}`)}`;
}

function sameMeaning(left: DeclarativeApiAssertion, right: DeclarativeApiAssertion): boolean {
  return (
    left.kind === right.kind &&
    canonicalStringify(left.config as JsonValue) === canonicalStringify(right.config as JsonValue)
  );
}

function normalized(assertions: readonly AnyApiAssertion[]): DeclarativeApiAssertion[] {
  return assertions.flatMap((assertion) => {
    const result = normalizeAssertion(assertion);
    return result.ok ? [result.assertion] : [];
  });
}

function applyToCase(
  testCase: ApiTestCase,
  edit: BulkAssertionEdit,
  template: DeclarativeApiAssertion | undefined,
  now: string
): { testCase: ApiTestCase; outcome: BulkCaseOutcome } {
  const current = normalized(testCase.assertions);
  const unchanged = (reason?: string) => ({
    testCase,
    outcome: {
      testCaseId: testCase.id,
      testCaseName: testCase.name,
      changed: false,
      affected: 0,
      ...(reason ? { reason } : {}),
    },
  });

  let next: DeclarativeApiAssertion[] = current;
  let affected = 0;
  let reason: string | undefined;

  if (edit.kind === "add") {
    if (!template) return unchanged("The assertion could not be read.");
    if (edit.skipWhenKindPresent && current.some((entry) => entry.kind === template.kind)) {
      return unchanged(`Already has a ${template.kind} assertion.`);
    }
    if (current.some((entry) => sameMeaning(entry, template))) {
      return unchanged("Already asserts exactly this.");
    }
    next = [
      ...current,
      { ...template, id: assertionId(testCase.id, template.kind, template.config) },
    ];
    affected = 1;
  } else if (edit.kind === "remove-kind") {
    next = current.filter((entry) => entry.kind !== edit.assertionKind);
    affected = current.length - next.length;
    if (affected === 0) reason = `No ${edit.assertionKind} assertion to remove.`;
  } else if (edit.kind === "set-enabled") {
    next = current.map((entry) =>
      entry.kind === edit.assertionKind && entry.enabled !== edit.enabled
        ? { ...entry, enabled: edit.enabled }
        : entry
    );
    affected = next.filter((entry, index) => entry !== current[index]).length;
    if (affected === 0) reason = `No ${edit.assertionKind} assertion changed state.`;
  } else {
    if (!template) return unchanged("The replacement config could not be read.");
    next = current.map((entry) => {
      if (entry.kind !== edit.assertionKind) return entry;
      const rebuilt = { ...entry, config: template.config } as DeclarativeApiAssertion;
      return sameMeaning(entry, rebuilt) ? entry : rebuilt;
    });
    affected = next.filter((entry, index) => entry !== current[index]).length;
    if (affected === 0) reason = `No ${edit.assertionKind} assertion needed rewriting.`;
  }

  if (affected === 0) return unchanged(reason);
  return {
    testCase: { ...testCase, assertions: next, updatedAt: now },
    outcome: {
      testCaseId: testCase.id,
      testCaseName: testCase.name,
      changed: true,
      affected,
    },
  };
}

/**
 * Builds the validated template an edit applies. `replace-config` borrows the
 * target kind's own validator by round-tripping a throwaway assertion, so bulk
 * edits can never write a config the single-case editor would reject.
 */
function editTemplate(
  edit: BulkAssertionEdit
): { ok: true; template?: DeclarativeApiAssertion } | { ok: false; errors: Array<{ path: string; message: string }> } {
  if (edit.kind === "add") {
    const result = normalizeAssertion(edit.assertion);
    return result.ok ? { ok: true, template: result.assertion } : { ok: false, errors: result.errors };
  }
  if (edit.kind === "replace-config") {
    const result = normalizeAssertion({
      id: "bulk-template",
      kind: edit.assertionKind,
      label: "bulk template",
      enabled: true,
      config: edit.config,
    });
    return result.ok ? { ok: true, template: result.assertion } : { ok: false, errors: result.errors };
  }
  return { ok: true };
}

export function applyBulkAssertionEdit(
  cases: readonly ApiTestCase[],
  edit: BulkAssertionEdit,
  options: { now?: string } = {}
): BulkAssertionResult {
  const template = editTemplate(edit);
  if (!template.ok) return { ok: false, errors: template.errors };

  const now = options.now ?? new Date().toISOString();
  const results = cases.map((testCase) => applyToCase(testCase, edit, template.template, now));
  return {
    ok: true,
    cases: results.map((entry) => entry.testCase),
    outcomes: results.map((entry) => entry.outcome),
    changedCases: results.filter((entry) => entry.outcome.changed).length,
    affectedAssertions: results.reduce((total, entry) => total + entry.outcome.affected, 0),
  };
}

export function describeBulkEdit(edit: BulkAssertionEdit): string {
  switch (edit.kind) {
    case "add":
      return `Add “${edit.assertion.label}”`;
    case "remove-kind":
      return `Remove every ${edit.assertionKind} assertion`;
    case "set-enabled":
      return `${edit.enabled ? "Enable" : "Disable"} every ${edit.assertionKind} assertion`;
    case "replace-config":
      return `Rewrite every ${edit.assertionKind} assertion`;
  }
}
