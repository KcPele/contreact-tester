import { normalizeAssertion, isSupportedAssertionKind } from "../assertion-normalization";
import type { AnyAssertionKind } from "../types";
import { findAssertionTemplateDefinition } from "./catalogue";
import { deepFreeze } from "./immutable";
import type { AnyAssertionTemplateDefinition, ResolvedTemplateInputs } from "./internal";
import {
  isPlainInputRecord,
  unsafeInputKey,
  validateNamespace,
  validateTemplateIdentifier,
  validateTemplateInput,
} from "./safety";
import type {
  AssertionTemplateError,
  AssertionTemplateInstantiationRequest,
  AssertionTemplateInstantiationResult,
  AssertionTemplateSelection,
  AssertionTemplateSkip,
} from "./types";

export const ASSERTION_TEMPLATE_CATALOGUE_VERSION = "1.0.0";
const MAX_SELECTIONS = 100;
const MAX_SUPPORTED_KINDS = 64;
const MAX_INPUT_KEYS = 16;
const REQUEST_KEYS = new Set(["namespace", "selections", "supportedKinds"]);
const SELECTION_KEYS = new Set(["templateId", "enabled", "inputs"]);

function error(
  templateId: string | null,
  code: AssertionTemplateError["code"],
  path: string,
  message: string
): AssertionTemplateError {
  return { templateId, code, path, message };
}

function invalid(errors: AssertionTemplateError[]): AssertionTemplateInstantiationResult {
  return deepFreeze({ ok: false, errors, assertions: [], skipped: [] });
}

function validateRequest(value: unknown): {
  request?: AssertionTemplateInstantiationRequest;
  errors: AssertionTemplateError[];
} {
  if (!isPlainInputRecord(value)) {
    return { errors: [error(null, "invalid-request", "request", "Request must be a plain object.")] };
  }
  const errors: AssertionTemplateError[] = [];
  const requestKeys = Object.keys(value);
  if (requestKeys.some((key) => unsafeInputKey(key) || !REQUEST_KEYS.has(key))) {
    errors.push(error(null, "invalid-request", "request", "Request field is not supported."));
  }
  const namespaceError = validateNamespace(value.namespace);
  if (namespaceError) errors.push(error(null, "invalid-request", "namespace", namespaceError));
  if (!Array.isArray(value.selections) || value.selections.length > MAX_SELECTIONS) {
    errors.push(error(null, "invalid-request", "selections",
      `Selections must be an array with at most ${MAX_SELECTIONS} items.`));
  }
  if (value.supportedKinds !== undefined && (!Array.isArray(value.supportedKinds) ||
      value.supportedKinds.length > MAX_SUPPORTED_KINDS ||
      new Set(value.supportedKinds).size !== value.supportedKinds.length ||
      value.supportedKinds.some((kind) => !isSupportedAssertionKind(kind)))) {
    errors.push(error(null, "invalid-request", "supportedKinds", "Supported kinds are invalid."));
  }
  if (errors.length > 0) return { errors };
  return { request: value as unknown as AssertionTemplateInstantiationRequest, errors };
}

function validateSelection(
  value: unknown,
  index: number
): { selection?: AssertionTemplateSelection; errors: AssertionTemplateError[] } {
  if (!isPlainInputRecord(value)) {
    return { errors: [error(null, "invalid-request", `selections.${index}`,
      "Selection must be a plain object.")] };
  }
  const candidateId = typeof value.templateId === "string" ? value.templateId : null;
  const templateId = candidateId && !validateTemplateIdentifier(candidateId) ? candidateId : null;
  const errors: AssertionTemplateError[] = [];
  if (Object.keys(value).some((key) => unsafeInputKey(key) || !SELECTION_KEYS.has(key))) {
    errors.push(error(templateId, "invalid-input", `selections.${index}`,
      "Selection field is not supported."));
  }
  if (!templateId) {
    errors.push(error(templateId, "invalid-input", `selections.${index}.templateId`,
      "Template ID is required and bounded."));
  }
  if (value.enabled !== undefined && typeof value.enabled !== "boolean") {
    errors.push(error(templateId, "invalid-input", `selections.${index}.enabled`,
      "Enabled must be a boolean."));
  }
  if (value.inputs !== undefined && !isPlainInputRecord(value.inputs)) {
    errors.push(error(templateId, "invalid-input", `selections.${index}.inputs`,
      "Inputs must be a plain object."));
  }
  return errors.length > 0
    ? { errors }
    : { selection: value as unknown as AssertionTemplateSelection, errors };
}

function resolveInputs(
  definition: AnyAssertionTemplateDefinition,
  selection: AssertionTemplateSelection,
  index: number
): { inputs?: ResolvedTemplateInputs; missing: string[]; errors: AssertionTemplateError[] } {
  const provided = selection.inputs ?? {};
  const known = new Set(definition.inputs.map((item) => item.key));
  const errors: AssertionTemplateError[] = [];
  const inputKeys = Object.keys(provided);
  if (inputKeys.length > MAX_INPUT_KEYS ||
      inputKeys.some((key) => unsafeInputKey(key) || !known.has(key))) {
    errors.push(error(definition.id, "invalid-input", `selections.${index}.inputs`,
      "Template input is not supported or exceeds the input-key limit."));
  }
  const resolved: Record<string, string | number | boolean> = {};
  const missing: string[] = [];
  for (const input of definition.inputs) {
    const value = Object.hasOwn(provided, input.key) ? provided[input.key] : input.defaultValue;
    if (value === undefined) {
      if (input.required) missing.push(input.key);
      continue;
    }
    const issue = validateTemplateInput(input, value);
    if (issue) {
      errors.push(error(definition.id, "invalid-input",
        `selections.${index}.inputs.${input.key}`, issue));
      continue;
    }
    resolved[input.key] = value as string | number | boolean;
  }
  return { inputs: resolved, missing, errors };
}

function stableAssertionId(
  namespace: string,
  definition: AnyAssertionTemplateDefinition
): string {
  return `template-assertion:${encodeURIComponent(namespace)}:${definition.id}`;
}

function instantiateAssertionTemplatesUnsafe(
  value: unknown
): AssertionTemplateInstantiationResult {
  const validated = validateRequest(value);
  if (!validated.request) return invalid(validated.errors);
  const request = validated.request;
  const selectionResults = request.selections.map(validateSelection);
  const errors = selectionResults.flatMap((result) => result.errors);
  const selections = selectionResults.flatMap((result) => result.selection ? [result.selection] : []);
  const counts = new Map<string, number>();
  for (const selection of selections) {
    counts.set(selection.templateId, (counts.get(selection.templateId) ?? 0) + 1);
  }
  for (const [templateId, count] of counts) {
    if (count > 1) errors.push(error(templateId, "duplicate-selection", "selections",
      "Each template may be selected only once per instantiation."));
  }
  if (errors.length > 0) return invalid(errors);

  const supported = request.supportedKinds
    ? new Set<AnyAssertionKind>(request.supportedKinds)
    : undefined;
  const assertions: unknown[] = [];
  const skipped: AssertionTemplateSkip[] = [];
  for (const selection of [...selections].sort((left, right) =>
    left.templateId.localeCompare(right.templateId))) {
    const definition = findAssertionTemplateDefinition(selection.templateId);
    if (!definition) {
      errors.push(error(selection.templateId, "unknown-template", "templateId",
        "Assertion template does not exist."));
      continue;
    }
    const resolved = resolveInputs(definition, selection, request.selections.indexOf(selection));
    errors.push(...resolved.errors);
    if (resolved.errors.length > 0 || !resolved.inputs) continue;
    if (resolved.missing.length > 0) {
      skipped.push({
        templateId: definition.id,
        code: "missing-input",
        message: "Required template inputs are not configured.",
        missingInputs: resolved.missing,
      });
      continue;
    }
    if (supported && !supported.has(definition.assertionKind)) {
      skipped.push({
        templateId: definition.id,
        code: "unsupported-kind",
        message: `Assertion kind ${definition.assertionKind} is unavailable to the caller.`,
        missingInputs: [],
      });
      continue;
    }
    assertions.push({
      id: stableAssertionId(request.namespace, definition),
      kind: definition.assertionKind,
      label: definition.title,
      enabled: selection.enabled ?? true,
      config: definition.build(resolved.inputs),
    });
  }
  if (errors.length > 0) return invalid(errors);
  const normalized = assertions.map(normalizeAssertion);
  for (let index = 0; index < normalized.length; index += 1) {
    const result = normalized[index];
    if (!result.ok) {
      errors.push(error(null, "normalization-failed", `assertions.${index}`,
        result.errors.map((item) => `${item.path}: ${item.message}`).join("; ")));
    }
  }
  if (errors.length > 0) return invalid(errors);
  return deepFreeze({
    ok: true,
    assertions: normalized.flatMap((result) => result.ok ? [result.assertion] : []),
    skipped: skipped.sort((left, right) => left.templateId.localeCompare(right.templateId)),
  });
}

export function instantiateAssertionTemplates(
  value: unknown
): AssertionTemplateInstantiationResult {
  try {
    return instantiateAssertionTemplatesUnsafe(value);
  } catch {
    return invalid([error(null, "invalid-request", "request",
      "Request could not be inspected safely.")]);
  }
}
