import type { EndpointConfig } from "@/lib/endpoints/types";
import { compareCodeUnits } from "../deterministic-order";

/**
 * Naming for generated sequences.
 *
 * A generated workflow is read by a human before it is trusted, so "Create
 * post" beats "POST /posts" and `createdPostId` beats `var1`. None of this
 * changes what runs; all of it changes whether anyone reviews it.
 */

export type ResourceNaming = {
  /** Plural noun taken from the collection path, e.g. `posts`. */
  plural: string;
  /** Best-effort singular, e.g. `post`. */
  singular: string;
  /** Sentence-case label for a workflow name, e.g. `Post`. */
  title: string;
};

/** Irregulars worth knowing; everything else falls back to suffix rules. */
const IRREGULAR_SINGULARS: Record<string, string> = {
  people: "person",
  children: "child",
  men: "man",
  women: "woman",
  data: "datum",
  media: "medium",
  criteria: "criterion",
  indices: "index",
};

export function singularize(plural: string): string {
  const lower = plural.toLowerCase();
  const irregular = IRREGULAR_SINGULARS[lower];
  if (irregular) return irregular;
  if (/[^aeiou]ies$/.test(lower)) return `${lower.slice(0, -3)}y`;
  if (/(?:ch|sh|ss|x|z)es$/.test(lower)) return lower.slice(0, -2);
  // "status" and "analysis" are singular already; trimming the s would rename
  // the resource in every generated case for no reason.
  if (/(?:ss|us|is)$/.test(lower)) return lower;
  if (/s$/.test(lower)) return lower.slice(0, -1);
  return lower;
}

function words(segment: string): string[] {
  return segment
    .replace(/[_-]+/g, " ")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .split(" ")
    .filter((word) => word.length > 0);
}

export function resourceFromPath(collectionPath: string): ResourceNaming {
  const parts = collectionPath.split("/").filter((part) => part.length > 0);
  const last = parts[parts.length - 1] ?? "resource";
  const plural = last;
  const singular = singularize(last);
  const title = words(singular)
    .map((word, index) =>
      index === 0 ? `${word[0].toUpperCase()}${word.slice(1)}` : word.toLowerCase()
    )
    .join(" ");
  return { plural, singular, title: title.length > 0 ? title : "Resource" };
}

function camelCase(value: string): string {
  const parts = words(value);
  return parts
    .map((word, index) =>
      index === 0
        ? word.toLowerCase()
        : `${word[0].toUpperCase()}${word.slice(1).toLowerCase()}`
    )
    .join("");
}

/**
 * A runtime variable name the workflow schema accepts: it must start with a
 * letter or underscore and contain only word characters, dots, and dashes.
 */
export function variableNameFor(
  resource: Pick<ResourceNaming, "singular">,
  identifierField: string
): string {
  const field = camelCase(identifierField.split(".").pop() ?? "id");
  const noun = camelCase(resource.singular);
  const suffix = `${noun[0]?.toUpperCase() ?? ""}${noun.slice(1)}`;
  const candidate = `created${suffix}${field[0]?.toUpperCase() ?? ""}${field.slice(1)}`;
  const sanitized = candidate.replace(/[^\w.-]/g, "");
  return /^[A-Za-z_]/.test(sanitized) ? sanitized : `created${sanitized}`;
}

function schemaProperties(schema: unknown): string[] {
  if (schema === null || typeof schema !== "object" || Array.isArray(schema)) return [];
  const node = schema as Record<string, unknown>;
  const own = node.properties;
  const names =
    own !== null && typeof own === "object" && !Array.isArray(own) ? Object.keys(own) : [];
  const nested = ["oneOf", "anyOf", "allOf"].flatMap((key) => {
    const branches = node[key];
    return Array.isArray(branches) ? branches.flatMap(schemaProperties) : [];
  });
  return [...new Set([...names, ...nested])];
}

function createSuccessSchema(endpoint: EndpointConfig): unknown {
  const success = (endpoint.responseDefinitions ?? []).filter((definition) => {
    const status = Number(definition.status.trim());
    return Number.isInteger(status) && status >= 200 && status < 300;
  });
  return success.find((definition) => definition.schema !== undefined)?.schema;
}

export type IdentifierField = {
  field: string;
  /** True when nothing in the spec named it and `id` was assumed. */
  inferred: boolean;
};

/**
 * Which field of the create response holds the identifier.
 *
 * Preference runs from most specific to least: the name the item path already
 * uses, then `id`, then a property that looks like an identifier. Guessing is
 * allowed but is always reported, because a sequence that carries the wrong
 * field fails on the read step for a reason that looks like a backend bug.
 */
export function identifierFieldFor(
  createEndpoint: EndpointConfig,
  identifierParam: string
): IdentifierField {
  const properties = schemaProperties(createSuccessSchema(createEndpoint));
  if (properties.length === 0) return { field: "id", inferred: true };

  const exact = properties.find((name) => name === identifierParam);
  if (exact) return { field: exact, inferred: false };

  const plain = properties.find((name) => name.toLowerCase() === "id");
  if (plain) return { field: plain, inferred: false };

  const looksLikeId = properties
    .filter((name) => /(?:^|[_-])(id|uuid|key)$|Id$/.test(name))
    .sort(compareCodeUnits)[0];
  if (looksLikeId) return { field: looksLikeId, inferred: false };

  return { field: "id", inferred: true };
}
