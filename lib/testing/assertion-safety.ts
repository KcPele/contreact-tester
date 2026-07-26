import { parseBodyPathSegments } from "./body-path";

const MAX_JSON_DEPTH = 64;
const MAX_JSON_NODES = 20_000;
const MAX_JSON_TEXT_UNITS = 2_000_000;
const MAX_REGEX_LENGTH = 256;
export const MAX_REGEX_INPUT_LENGTH = 65_536;

export function validateBodyPath(path: string): string | undefined {
  if (path.length === 0) return "Path must not be empty";
  if (path === "$.") return "Path is invalid or unsafe";
  if (path.length > 1_024) return "Path is too long";
  const segments = parseBodyPathSegments(path);
  return segments && !segments.some((segment) =>
    segment === "__proto__" || segment === "prototype" || segment === "constructor"
  )
    ? undefined
    : "Path is invalid or unsafe";
}

export function validateJsonValue(value: unknown): string | undefined {
  const ancestors = new WeakSet<object>();
  let nodes = 0;
  let textUnits = 0;
  function visit(item: unknown, depth: number): string | undefined {
    nodes += 1;
    if (nodes > MAX_JSON_NODES) return "JSON value exceeds the node limit";
    if (depth > MAX_JSON_DEPTH) return "JSON value exceeds the depth limit";
    if (typeof item === "string") {
      textUnits += item.length;
      return textUnits <= MAX_JSON_TEXT_UNITS
        ? undefined
        : "JSON value exceeds the text limit";
    }
    if (item === null || typeof item === "boolean") {
      return undefined;
    }
    if (typeof item === "number") {
      return Number.isFinite(item) ? undefined : "JSON numbers must be finite";
    }
    if (typeof item !== "object") return "Value is not JSON-compatible";
    if (ancestors.has(item)) return "JSON value must not be cyclic";
    const prototype = Object.getPrototypeOf(item);
    if (!Array.isArray(item) && prototype !== Object.prototype && prototype !== null) {
      return "JSON objects must be plain objects";
    }
    ancestors.add(item);
    if (!Array.isArray(item)) {
      textUnits += Object.keys(item).reduce((total, key) => total + key.length, 0);
      if (textUnits > MAX_JSON_TEXT_UNITS) return "JSON value exceeds the text limit";
    }
    for (const child of Object.values(item)) {
      const error = visit(child, depth + 1);
      if (error) return error;
    }
    ancestors.delete(item);
    return undefined;
  }
  return visit(value, 0);
}

export function validateSafeRegexPattern(pattern: string): string | undefined {
  if (pattern.length === 0) return "Regex pattern must not be empty";
  if (pattern.length > MAX_REGEX_LENGTH) return "Regex pattern is too long";
  let escaped = false;
  let inClass = false;
  let variableQuantifiers = 0;
  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index];
    if (escaped) {
      if (!inClass && /[1-9]/.test(character)) {
        return "Regex backreferences are not supported";
      }
      escaped = false;
      continue;
    }
    if (character === "\\") {
      escaped = true;
      continue;
    }
    if (character === "[" && !inClass) {
      inClass = true;
      continue;
    }
    if (character === "]" && inClass) {
      inClass = false;
      continue;
    }
    if (inClass) continue;
    if (character === "(" || character === ")") {
      return "Regex groups and lookarounds are not supported";
    }
    if (character === "*" || character === "+" || character === "?") {
      variableQuantifiers += 1;
    }
    if (character === "{") {
      const closing = pattern.indexOf("}", index + 1);
      if (closing < 0) return "Regex pattern is malformed";
      const repetition = /^(\d+)(?:,(\d*))?$/.exec(pattern.slice(index + 1, closing));
      if (!repetition) return "Regex repetition is malformed";
      const lower = Number(repetition[1]);
      const upper = repetition[2] === undefined || repetition[2] === ""
        ? undefined
        : Number(repetition[2]);
      if (lower > 1_000 || (upper !== undefined && upper > 1_000)) {
        return "Regex repetition exceeds the safe limit";
      }
      if (repetition[2] !== undefined && upper !== lower) variableQuantifiers += 1;
      index = closing;
    }
    if (variableQuantifiers > 1) {
      return "Regex may contain at most one variable quantifier";
    }
  }
  if (escaped || inClass) return "Regex pattern is malformed";
  try {
    new RegExp(pattern, "u");
    return undefined;
  } catch {
    return "Regex pattern is invalid";
  }
}

export function compileSafeRegex(
  pattern: string,
  flags = ""
): RegExp | undefined {
  if (validateSafeRegexPattern(pattern)) return undefined;
  try {
    return new RegExp(pattern, flags);
  } catch {
    return undefined;
  }
}
