import {
  instantiateAssertionTemplates,
  type AssertionTemplate,
} from "@/lib/testing/assertion-templates";
import type { DeclarativeApiAssertion } from "@/lib/testing/types";

export type AssertionTemplateEditorResult =
  | { ok: true; assertions: readonly DeclarativeApiAssertion[] }
  | { ok: false; message: string };

export function initialAssertionTemplateInputs(
  template: AssertionTemplate
): Record<string, string | number | boolean> {
  return Object.fromEntries(template.inputs.map((input) => [
    input.key,
    input.defaultValue ?? "",
  ]));
}

function editorInputs(
  template: AssertionTemplate,
  raw: Record<string, string | number | boolean>
): { ok: true; inputs: Record<string, string | number | boolean> } | { ok: false; message: string } {
  const inputs: Record<string, string | number | boolean> = {};
  for (const input of template.inputs) {
    const value = raw[input.key];
    const empty = value === undefined || (typeof value === "string" && value.trim() === "");
    if (empty) {
      if (input.required) return { ok: false, message: `${input.label} is required.` };
      continue;
    }
    if (input.kind === "integer") {
      const parsed = typeof value === "number" ? value : Number(value);
      if (!Number.isSafeInteger(parsed)) {
        return { ok: false, message: `${input.label} must be a whole number.` };
      }
      inputs[input.key] = parsed;
    } else {
      inputs[input.key] = typeof value === "string" ? value.trim() : value;
    }
  }
  return { ok: true, inputs };
}

export function instantiateTemplateForEditor(
  namespace: string,
  template: AssertionTemplate,
  rawInputs: Record<string, string | number | boolean>
): AssertionTemplateEditorResult {
  const resolved = editorInputs(template, rawInputs);
  if (!resolved.ok) return resolved;
  const result = instantiateAssertionTemplates({
    namespace,
    selections: [{ templateId: template.id, inputs: resolved.inputs }],
  });
  if (!result.ok) {
    return { ok: false, message: result.errors[0]?.message ?? "Template configuration is invalid." };
  }
  if (result.skipped.length > 0) {
    return { ok: false, message: result.skipped[0].message };
  }
  return { ok: true, assertions: result.assertions };
}
