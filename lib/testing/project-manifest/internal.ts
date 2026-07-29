export const UNSAFE_JSON_KEYS = new Set(["__proto__", "prototype", "constructor"]);

export function compareCanonicalText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
