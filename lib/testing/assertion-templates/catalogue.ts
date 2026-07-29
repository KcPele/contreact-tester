import { BODY_ASSERTION_TEMPLATES } from "./definitions-body";
import { HTTP_ASSERTION_TEMPLATES } from "./definitions-http";
import { deepFreeze } from "./immutable";
import type { AnyAssertionTemplateDefinition } from "./internal";
import type { AssertionTemplate } from "./types";

const DEFINITIONS = deepFreeze([
  ...BODY_ASSERTION_TEMPLATES,
  ...HTTP_ASSERTION_TEMPLATES,
].sort((left, right) => left.id.localeCompare(right.id))) as readonly AnyAssertionTemplateDefinition[];

const PUBLIC_CATALOGUE = deepFreeze(DEFINITIONS.map((definition): AssertionTemplate => ({
  id: definition.id,
  category: definition.category,
  title: definition.title,
  description: definition.description,
  assertionKind: definition.assertionKind,
  inputs: definition.inputs,
})));

const BY_ID = new Map(DEFINITIONS.map((definition) => [definition.id, definition]));

export function listAssertionTemplates(): readonly AssertionTemplate[] {
  return PUBLIC_CATALOGUE;
}

export function findAssertionTemplateDefinition(
  id: string
): AnyAssertionTemplateDefinition | undefined {
  return BY_ID.get(id);
}
