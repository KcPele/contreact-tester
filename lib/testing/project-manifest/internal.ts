export const UNSAFE_JSON_KEYS = new Set(["__proto__", "prototype", "constructor"]);

export function compareCanonicalText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * Collections added after schema version 1 shipped.
 *
 * They are digested only when present, so a manifest written before a feature
 * existed keeps its original digest. The list lives here because the digest is
 * computed in three places — canonical content, validation, and import — and a
 * key present in one but not another silently breaks digest verification.
 */
export const OPTIONAL_CONTENT_KEYS = [
  "contracts",
  "contractTestCases",
  "contractSuites",
  "quarantine",
  "aggregateAssertions",
] as const;

export type OptionalContentKey = (typeof OPTIONAL_CONTENT_KEYS)[number];

export function pickOptionalContent<T extends Partial<Record<OptionalContentKey, unknown>>>(
  source: T
): Partial<Pick<T, OptionalContentKey & keyof T>> {
  const picked: Record<string, unknown> = {};
  for (const key of OPTIONAL_CONTENT_KEYS) {
    if (source[key] !== undefined) picked[key] = source[key];
  }
  return picked as Partial<Pick<T, OptionalContentKey & keyof T>>;
}
