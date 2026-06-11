import { getPath } from "@/lib/utils";
import { isLosslessNumber } from "@/lib/json";

/**
 * Placeholder substitution shared by auth chains and endpoint bodies.
 * Scalars: {{wallet}} {{signature}} {{chainId}} {{fingerprint}} {{message}}
 * {{token}}. Step refs: {{step2.data.nonce}} — a field from step 2's
 * response (auth chain order). A value that is exactly one placeholder
 * keeps its type.
 */
export type PlaceholderContext = {
  scalars: Record<string, string | number>;
  /** Step responses in current order (stepN is 1-based). */
  stepResponses: unknown[];
};

export function resolvePlaceholder(
  key: string,
  ctx: PlaceholderContext
): string | number | undefined {
  const stepRef = key.match(/^step(\d+)\.(.+)$/);
  if (stepRef) {
    const value = getPath(
      ctx.stepResponses[Number(stepRef[1]) - 1],
      stepRef[2]
    );
    if (value === undefined || value === null) return undefined;
    return typeof value === "number" ? value : String(value);
  }
  return ctx.scalars[key];
}

/** Replace {{placeholders}}; a value that IS one placeholder keeps its type. */
export function substitute(
  value: string,
  ctx: PlaceholderContext
): string | number {
  const exact = value.match(/^\{\{\s*([\w.]+)\s*\}\}$/);
  if (exact) {
    const resolved = resolvePlaceholder(exact[1], ctx);
    if (resolved !== undefined) return resolved;
  }
  return value.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, key: string) => {
    const resolved = resolvePlaceholder(key, ctx);
    return resolved === undefined ? m : String(resolved);
  });
}

export function buildRecord(
  template: Record<string, string>,
  ctx: PlaceholderContext,
  stringly: false
): Record<string, unknown>;
export function buildRecord(
  template: Record<string, string>,
  ctx: PlaceholderContext,
  stringly: true
): Record<string, string>;
export function buildRecord(
  template: Record<string, string>,
  ctx: PlaceholderContext,
  stringly: boolean
) {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(template)) {
    const substituted = substitute(value, ctx);
    out[key] = stringly ? String(substituted) : substituted;
  }
  return out;
}

/**
 * Walk a parsed (lossless) JSON value and substitute placeholders in every
 * string leaf — "{{chainId}}" becomes the number, embedded placeholders
 * become text.
 */
export function substituteJsonValues(
  value: unknown,
  ctx: PlaceholderContext
): unknown {
  if (typeof value === "string") return substitute(value, ctx);
  if (value === null || isLosslessNumber(value)) return value;
  if (Array.isArray(value)) {
    return value.map((item) => substituteJsonValues(item, ctx));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) {
      out[key] = substituteJsonValues(v, ctx);
    }
    return out;
  }
  return value;
}
