import type {
  AnyAssertionKind,
  AssertionConfigMap,
} from "../types";
import type {
  AssertionTemplate,
  AssertionTemplateInput,
} from "./types";

export type ResolvedTemplateInputs = Readonly<Record<string, string | number | boolean>>;

export type AssertionTemplateDefinition<Kind extends AnyAssertionKind = AnyAssertionKind> =
  AssertionTemplate & Readonly<{
    assertionKind: Kind;
    build(inputs: ResolvedTemplateInputs): AssertionConfigMap[Kind];
  }>;

export type AnyAssertionTemplateDefinition = {
  [Kind in AnyAssertionKind]: AssertionTemplateDefinition<Kind>;
}[AnyAssertionKind];

export function defineTemplate<Kind extends AnyAssertionKind>(
  definition: AssertionTemplateDefinition<Kind>
): AssertionTemplateDefinition<Kind> {
  return definition;
}

export function input(
  definition: AssertionTemplateInput
): AssertionTemplateInput {
  return definition;
}
