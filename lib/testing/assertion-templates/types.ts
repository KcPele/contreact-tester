import type {
  AnyAssertionKind,
  DeclarativeApiAssertion,
} from "../types";

export type AssertionTemplateCategory =
  | "budget"
  | "cache"
  | "collection"
  | "cookie"
  | "cors"
  | "envelope"
  | "lifecycle"
  | "observability"
  | "pagination"
  | "protocol"
  | "rate-limit"
  | "resource"
  | "security"
  | "temporal";

export type AssertionTemplateInputKind =
  | "body-path"
  | "cookie-name"
  | "enum"
  | "header-name"
  | "integer"
  | "origin"
  | "regex"
  | "value-type";

export type AssertionTemplateInput = Readonly<{
  key: string;
  label: string;
  description: string;
  kind: AssertionTemplateInputKind;
  required: boolean;
  defaultValue?: string | number | boolean;
  minimum?: number;
  maximum?: number;
  maximumLength?: number;
  options?: readonly string[];
}>;

export type AssertionTemplate = Readonly<{
  id: string;
  category: AssertionTemplateCategory;
  title: string;
  description: string;
  assertionKind: AnyAssertionKind;
  inputs: readonly AssertionTemplateInput[];
}>;

export type AssertionTemplateSelection = Readonly<{
  templateId: string;
  enabled?: boolean;
  inputs?: Readonly<Record<string, unknown>>;
}>;

export type AssertionTemplateInstantiationRequest = Readonly<{
  namespace: string;
  selections: readonly AssertionTemplateSelection[];
  supportedKinds?: readonly AnyAssertionKind[];
}>;

export type AssertionTemplateSkip = Readonly<{
  templateId: string;
  code: "missing-input" | "unsupported-kind";
  message: string;
  missingInputs: readonly string[];
}>;

export type AssertionTemplateError = Readonly<{
  templateId: string | null;
  code:
    | "duplicate-selection"
    | "invalid-input"
    | "invalid-request"
    | "normalization-failed"
    | "unknown-template";
  path: string;
  message: string;
}>;

export type AssertionTemplateInstantiationResult =
  | Readonly<{
      ok: true;
      assertions: readonly DeclarativeApiAssertion[];
      skipped: readonly AssertionTemplateSkip[];
    }>
  | Readonly<{
      ok: false;
      errors: readonly AssertionTemplateError[];
      assertions: readonly [];
      skipped: readonly [];
    }>;
