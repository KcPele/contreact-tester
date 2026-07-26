import { addSkip, addValue, type GenerationContext } from "./generation-context";
import { boundedOwnEntries, representativeValue, schemaObject, schemaType, type JsonObject } from "./schema-core";
import type { GenerationProvenance } from "./types";
import { schemaCanGenerate, valueClearlyValid } from "./schema-validation";

type Recurse = (input: unknown, context: GenerationContext, provenance: GenerationProvenance, depth: number) => void;

type BranchDomain = { type?: string; values?: Set<string> };

function branchDomain(schema: JsonObject): BranchDomain | undefined {
  if (schema.const !== undefined) {
    return { type: schemaType(schema), values: new Set([JSON.stringify(schema.const)]) };
  }
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return { type: schemaType(schema), values: new Set(schema.enum.map((value) => JSON.stringify(value))) };
  }
  const type = schemaType(schema);
  return type ? { type } : undefined;
}

function oneOfIsCoherent(branches: JsonObject[]): boolean {
  const domains = branches.map(branchDomain);
  if (domains.some((value) => value === undefined)) return false;
  for (let left = 0; left < domains.length; left += 1) {
    for (let right = left + 1; right < domains.length; right += 1) {
      const a = domains[left] as BranchDomain;
      const b = domains[right] as BranchDomain;
      const numericOverlap = (a.type === "integer" && b.type === "number")
        || (a.type === "number" && b.type === "integer");
      if (a.type !== b.type && !numericOverlap) continue;
      if (!a.values || !b.values) return false;
      if ([...a.values].some((value) => b.values?.has(value))) return false;
    }
  }
  return true;
}

function mergeObjects(target: JsonObject, source: JsonObject, maximum: number): JsonObject | undefined {
  const targetProperties = schemaObject(target.properties) ?? {};
  const sourceProperties = schemaObject(source.properties) ?? {};
  const targetEntries = boundedOwnEntries(targetProperties, maximum + 1);
  const sourceEntries = boundedOwnEntries(sourceProperties, maximum + 1);
  if (targetEntries.length > maximum || sourceEntries.length > maximum) return undefined;
  const combinedNames = new Set([...targetEntries, ...sourceEntries].map(([name]) => name));
  if (combinedNames.size > maximum) return undefined;
  const targetRequired = Array.isArray(target.required) ? target.required : [];
  const sourceRequired = Array.isArray(source.required) ? source.required : [];
  if (targetRequired.length > maximum || sourceRequired.length > maximum) return undefined;
  const sourceNames = new Map(sourceEntries);
  for (const [name, targetProperty] of targetEntries) {
    const left = schemaObject(targetProperty);
    const right = schemaObject(sourceNames.get(name));
    const leftType = left ? schemaType(left) : undefined;
    const rightType = right ? schemaType(right) : undefined;
    if (leftType && rightType && leftType !== rightType) return undefined;
    if (left && right && JSON.stringify(left) !== JSON.stringify(right)) return undefined;
  }
  return {
    ...target,
    ...source,
    type: "object",
    properties: Object.fromEntries([...targetEntries, ...sourceEntries]),
    required: [...new Set([
      ...targetRequired,
      ...sourceRequired,
    ])],
    additionalProperties:
      target.additionalProperties === false || source.additionalProperties === false
        ? false
        : source.additionalProperties ?? target.additionalProperties,
  };
}

function mergeAllOf(branches: JsonObject[], maximumProperties: number): JsonObject | undefined {
  const exclusiveCount = branches.filter((branch) =>
    branch.exclusiveMinimum !== undefined || branch.exclusiveMaximum !== undefined
  ).length;
  if (exclusiveCount > 1) return undefined;
  let merged: JsonObject = {};
  let type: string | undefined;
  for (const branch of branches) {
    const branchType = schemaType(branch);
    if (type && branchType && type !== branchType) return undefined;
    type = type ?? branchType;
    if (type === "object") {
      const objectMerge = mergeObjects(merged, branch, maximumProperties);
      if (!objectMerge) return undefined;
      merged = objectMerge;
    }
    else {
      const next: JsonObject = { ...merged, ...branch, ...(type ? { type } : {}) };
      const lower = [merged.minimum, branch.minimum].filter((value): value is number => typeof value === "number");
      const upper = [merged.maximum, branch.maximum].filter((value): value is number => typeof value === "number");
      const minLengths = [merged.minLength, branch.minLength].filter((value): value is number => typeof value === "number");
      const maxLengths = [merged.maxLength, branch.maxLength].filter((value): value is number => typeof value === "number");
      if (lower.length > 0) next.minimum = Math.max(...lower);
      if (upper.length > 0) next.maximum = Math.min(...upper);
      if (minLengths.length > 0) next.minLength = Math.max(...minLengths);
      if (maxLengths.length > 0) next.maxLength = Math.min(...maxLengths);
      if (merged.const !== undefined && branch.const !== undefined && !Object.is(merged.const, branch.const)) return undefined;
      if (Array.isArray(merged.enum) && Array.isArray(branch.enum)) {
        const branchEnum = branch.enum;
        const intersection = merged.enum.filter((left) =>
          branchEnum.some((right) => JSON.stringify(left) === JSON.stringify(right))
        );
        if (intersection.length === 0) return undefined;
        next.enum = intersection;
      }
      const leftMultiple = typeof merged.multipleOf === "number" ? merged.multipleOf : undefined;
      const rightMultiple = typeof branch.multipleOf === "number" ? branch.multipleOf : undefined;
      if (leftMultiple !== undefined && rightMultiple !== undefined) {
        if (type !== "integer" || !Number.isSafeInteger(leftMultiple) || !Number.isSafeInteger(rightMultiple)) return undefined;
        const gcd = (left: number, right: number): number => right === 0 ? Math.abs(left) : gcd(right, left % right);
        const combined = Math.abs(leftMultiple * rightMultiple) / gcd(leftMultiple, rightMultiple);
        if (!Number.isSafeInteger(combined)) return undefined;
        next.multipleOf = combined;
      }
      const constant = merged.const ?? branch.const;
      if (constant !== undefined && Array.isArray(next.enum) && !next.enum.some((value) => Object.is(value, constant))) {
        return undefined;
      }
      merged = next;
    }
  }
  const minimum = typeof merged.minimum === "number" ? merged.minimum : undefined;
  const maximum = typeof merged.maximum === "number" ? merged.maximum : undefined;
  const minLength = typeof merged.minLength === "number" ? merged.minLength : undefined;
  const maxLength = typeof merged.maxLength === "number" ? merged.maxLength : undefined;
  if (minimum !== undefined && maximum !== undefined && minimum > maximum) return undefined;
  if (minLength !== undefined && maxLength !== undefined && minLength > maxLength) return undefined;
  return merged;
}

export function generateCompositionValues(
  schema: JsonObject,
  context: GenerationContext,
  provenance: GenerationProvenance,
  depth: number,
  recurse: Recurse
): boolean {
  const schemaEntries = boundedOwnEntries(schema, context.limits.maxObjectProperties + 1);
  if (schemaEntries.length > context.limits.maxObjectProperties) {
    addSkip(context, provenance, "max-object-properties", "Composition properties exceed the configured limit.", "composition");
    return true;
  }
  const compositionKeywords = ["oneOf", "anyOf", "allOf"].filter((key) => schema[key] !== undefined);
  const metadataKeys = new Set(["title", "description", "deprecated", "readOnly", "writeOnly"]);
  const siblingConstraints = schemaEntries.map(([key]) => key).filter((key) =>
    !compositionKeywords.includes(key) && !metadataKeys.has(key)
  );
  if (compositionKeywords.length > 0 && siblingConstraints.length > 0) {
    addSkip(context, provenance, "unsupported-composition-siblings", "Composition sibling constraints cannot be combined safely.", "composition");
    return true;
  }
  for (const keyword of ["oneOf", "anyOf"] as const) {
    if (!Array.isArray(schema[keyword])) continue;
    const rawBranches = schema[keyword];
    const branches = rawBranches.slice(0, context.limits.maxChoices)
      .map(schemaObject)
      .filter((branch): branch is JsonObject => branch !== undefined);
    if (rawBranches.length > context.limits.maxChoices) {
      addSkip(context, provenance, "max-choices", `${keyword} branches were bounded by the configured choice limit.`, "composition", keyword);
    }
    if (branches.length === 0) {
      addSkip(context, provenance, `impossible-${keyword}`, `${keyword} has no usable branches.`, "composition");
      return true;
    }
    const branchSchemasAreValid = branches.every((branch, index) => schemaCanGenerate(
      branch,
      context,
      { ...provenance, schemaPath: `${provenance.schemaPath}.${keyword}.${index}` }
    ));
    if (!branchSchemasAreValid) {
      addSkip(context, provenance, `malformed-${keyword}`, `${keyword} contains an invalid branch.`, "composition");
      return true;
    }
    if (keyword === "oneOf" && !oneOfIsCoherent(branches)) {
      addSkip(context, provenance, "ambiguous-one-of", "oneOf exclusivity cannot be proven safely.", "composition");
      return true;
    }
    branches.forEach((branch, index) => {
      const value = representativeValue(branch, context, provenance, depth + 1);
      if (value === undefined || !valueClearlyValid(value, branch)) {
        addSkip(context, provenance, "unrepresentable-composition", `${keyword} branch ${index} has no safe representative.`, "composition", `${keyword}-${index}`);
      } else {
        addValue(context, provenance, "composition", `${keyword}-${index}`, "valid", value);
        recurse(branch, context, { ...provenance, schemaPath: `${provenance.schemaPath}.${keyword}.${index}` }, depth + 1);
      }
    });
    return true;
  }
  if (!Array.isArray(schema.allOf)) return false;
  const rawBranches = schema.allOf;
  if (rawBranches.length > context.limits.maxChoices) {
    addSkip(context, provenance, "max-choices", "allOf branches exceed the configured choice limit.", "composition");
    return true;
  }
  const branches = rawBranches
    .map(schemaObject)
    .filter((branch): branch is JsonObject => branch !== undefined);
  const branchesAreValid = branches.length === rawBranches.length && branches.every((branch, index) => schemaCanGenerate(
    branch,
    context,
    { ...provenance, schemaPath: `${provenance.schemaPath}.allOf.${index}` }
  ));
  const merged = branchesAreValid
    ? mergeAllOf(branches, context.limits.maxObjectProperties)
    : undefined;
  if (!merged) {
    addSkip(context, provenance, "impossible-all-of", "allOf constraints cannot be combined coherently.", "composition");
    return true;
  }
  const value = representativeValue(merged, context, provenance, depth + 1);
  if (value === undefined || !valueClearlyValid(value, merged)) addSkip(context, provenance, "unrepresentable-composition", "allOf has no safe representative.", "composition");
  else {
    addValue(context, provenance, "composition", "allOf", "valid", value);
    recurse(merged, context, { ...provenance, schemaPath: `${provenance.schemaPath}.allOf` }, depth + 1);
  }
  return true;
}
