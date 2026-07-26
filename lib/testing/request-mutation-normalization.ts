import { z } from "zod";
import { validateJsonValue } from "./assertion-safety";
import { REQUEST_MUTATION_LIMITS, utf8Bytes } from "./request-mutation-limits";
import type { RequestMutationPlan, RequestMutationTarget } from "./types";

export type RequestMutationPlanNormalization =
  | { ok: true; plan: RequestMutationPlan }
  | { ok: false; reason: string };

const unsafeSegment = new Set(["__proto__", "prototype", "constructor"]);
const identifier = z.string().trim().min(1).max(128).refine(
  (value) => !/[\r\n]/.test(value), "must not contain line breaks"
);
const name = z.string().min(1).max(REQUEST_MUTATION_LIMITS.maxNameLength).refine(
  (value) => !/[\r\n]/.test(value) && !unsafeSegment.has(value),
  "must be a safe non-empty name"
);
const pathSegment = z.union([
  name,
  z.number().int().nonnegative().max(REQUEST_MUTATION_LIMITS.maxArrayItems),
]);
const bodyTarget = z.strictObject({
  location: z.literal("body"),
  path: z.array(pathSegment).max(REQUEST_MUTATION_LIMITS.maxPathDepth),
});
const namedTarget = z.discriminatedUnion("location", [
  z.strictObject({ location: z.literal("path"), name }),
  z.strictObject({ location: z.literal("query"), name, occurrence: z.number().int().nonnegative().max(REQUEST_MUTATION_LIMITS.maxArrayItems).optional() }),
  z.strictObject({ location: z.literal("header"), name }),
  z.strictObject({ location: z.literal("cookie"), name }),
]);
const inputTarget = z.union([namedTarget, bodyTarget]);
const anyTarget = z.union([
  inputTarget,
  z.strictObject({ location: z.literal("method") }),
  z.strictObject({ location: z.literal("content-type") }),
]);
function exceedsValueDepth(value: unknown, depth = 0): boolean {
  if (depth > REQUEST_MUTATION_LIMITS.maxValueDepth) return true;
  if (Array.isArray(value)) return value.some((item) => exceedsValueDepth(item, depth + 1));
  if (typeof value === "object" && value !== null) {
    return Object.values(value).some((item) => exceedsValueDepth(item, depth + 1));
  }
  return false;
}
function containsSecretTemplate(value: unknown): boolean {
  if (typeof value === "string") return /\{\{\s*secret\./i.test(value);
  if (Array.isArray(value)) return value.some(containsSecretTemplate);
  if (typeof value === "object" && value !== null) return Object.values(value).some(containsSecretTemplate);
  return false;
}
const jsonValue = z.unknown().superRefine((value, context) => {
  const error = validateJsonValue(value);
  if (error) context.addIssue({ code: "custom", message: error });
  if (exceedsValueDepth(value)) context.addIssue({ code: "custom", message: "value exceeds the depth limit" });
  if (containsSecretTemplate(value)) context.addIssue({ code: "custom", message: "secret templates are not allowed in mutation values" });
  try {
    if (utf8Bytes(JSON.stringify(value)) > REQUEST_MUTATION_LIMITS.maxValueBytes) {
      context.addIssue({ code: "custom", message: "value exceeds the byte limit" });
    }
  } catch {
    context.addIssue({ code: "custom", message: "value is not JSON-compatible" });
  }
});
const simpleKinds = z.enum([
  "remove", "empty", "whitespace", "wrong-type", "invalid-format",
  "outside-enum", "below-min", "above-max", "pattern-mismatch",
  "duplicate-array",
]);
const mutation = z.discriminatedUnion("kind", [
  z.strictObject({ id: identifier, kind: z.literal("set"), target: anyTarget, value: jsonValue }),
  z.strictObject({ id: identifier, kind: z.literal("additional-property"), target: bodyTarget, property: name, value: jsonValue }),
  z.strictObject({ id: identifier, kind: z.literal("null"), target: bodyTarget }),
  z.strictObject({ id: identifier, kind: simpleKinds, target: inputTarget }),
]);
const planSchema = z.strictObject({
  version: z.literal(1),
  mutations: z.array(mutation).min(1).max(REQUEST_MUTATION_LIMITS.maxMutations),
  safePolicy: z.strictObject({
    methodProbe: z.strictObject({
      allowedMethods: z.array(z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])).min(1).max(7),
    }).optional(),
    contentTypeProbe: z.strictObject({
      allowedMediaTypes: z.array(z.string().trim().min(3).max(256).regex(/^[^\s/;]+\/[^\s;]+$/)).min(1).max(20),
    }).optional(),
  }).optional(),
});

function targetConflict(left: RequestMutationTarget, right: RequestMutationTarget): boolean {
  if (left.location === "content-type") {
    return right.location === "content-type" ||
      (right.location === "header" && right.name.toLowerCase() === "content-type");
  }
  if (right.location === "content-type") return targetConflict(right, left);
  if (left.location === "cookie") {
    return (right.location === "cookie" && left.name.toLowerCase() === right.name.toLowerCase()) ||
      (right.location === "header" && right.name.toLowerCase() === "cookie");
  }
  if (right.location === "cookie") return targetConflict(right, left);
  if (left.location !== right.location) return false;
  if (left.location === "method") return true;
  if (left.location === "body" && right.location === "body") {
    const length = Math.min(left.path.length, right.path.length);
    return left.path.slice(0, length).every((segment, index) =>
      String(segment) === String(right.path[index])
    );
  }
  if (left.location === "query" && right.location === "query") {
    return left.name === right.name &&
      (left.occurrence === undefined || right.occurrence === undefined || left.occurrence === right.occurrence);
  }
  return "name" in left && "name" in right &&
    left.name.toLowerCase() === right.name.toLowerCase();
}

function semanticError(plan: RequestMutationPlan): string | undefined {
  const ids = new Set<string>();
  for (const [index, mutation] of plan.mutations.entries()) {
    if (ids.has(mutation.id)) return `mutations.${index}.id: mutation IDs must be unique`;
    ids.add(mutation.id);
    if ((mutation.target.location === "method" || mutation.target.location === "content-type") && mutation.kind !== "set") {
      return `mutations.${index}.kind: request probes only support set`;
    }
    if (mutation.kind === "duplicate-array" && !["body", "query"].includes(mutation.target.location)) {
      return `mutations.${index}.target: duplicate-array requires a body or query target`;
    }
    for (let previous = 0; previous < index; previous += 1) {
      if (targetConflict(plan.mutations[previous].target, mutation.target)) {
        return `mutations.${index}.target: conflicts with mutation ${plan.mutations[previous].id}`;
      }
    }
  }
  return undefined;
}

export function normalizeRequestMutationPlan(value: unknown): RequestMutationPlanNormalization {
  try {
    const parsed = planSchema.safeParse(value);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return { ok: false, reason: `${issue.path.join(".") || "plan"}: ${issue.message}` };
    }
    const plan = parsed.data as RequestMutationPlan;
    const semantic = semanticError(plan);
    if (semantic) return { ok: false, reason: semantic };
    if (utf8Bytes(JSON.stringify(plan)) > REQUEST_MUTATION_LIMITS.maxPlanBytes) {
      return { ok: false, reason: "plan: exceeds the byte limit" };
    }
    return { ok: true, plan: structuredClone(plan) };
  } catch {
    return {
      ok: false,
      reason: "plan: could not be normalized safely",
    };
  }
}
