import type { JsonValue } from "./types";

/**
 * Comparison and normalization primitives for decoded chain values.
 *
 * Three rules prevent the top sources of false failures in ABI-driven
 * contract testing:
 *
 * 1. BigInt-safe — values never pass through `Number`; decimal strings
 *    compare at arbitrary precision, so uint256 ranges survive intact.
 * 2. Decimal-aware — `"1.0"`, `"1"`, `1`, and `1n` compare equal
 *    numerically when at least one side is a decoded numeric value.
 * 3. Checksum-insensitive — address-shaped strings compare
 *    case-insensitively, so a pasted lowercase address matches an
 *    EIP-55 checksummed return value.
 */

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const DECIMAL_RE = /^-?\d+(\.\d+)?$/;

export type DecimalParts = {
  negative: boolean;
  /** Integer digits with no leading zeros ("0" when the value is zero). */
  int: string;
  /** Fraction digits with no trailing zeros ("" when there is no fraction). */
  frac: string;
};

/**
 * Parse a decimal string, number, or bigint into sign/magnitude parts.
 * Returns null for anything that is not a plain decimal: hex strings,
 * scientific notation, NaN/Infinity, and unsafe-integer numbers (whose
 * decimal expansion no longer matches the intended value).
 */
export function parseDecimal(
  value: string | number | bigint
): DecimalParts | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    if (Number.isInteger(value) && !Number.isSafeInteger(value)) return null;
  }
  const text = String(value);
  if (!DECIMAL_RE.test(text)) return null;
  const negative = text.startsWith("-");
  const unsigned = negative ? text.slice(1) : text;
  const [rawInt, rawFrac = ""] = unsigned.split(".");
  const int = rawInt.replace(/^0+(?=\d)/, "");
  const frac = rawFrac.replace(/0+$/, "");
  // "-0" and "0" are the same number.
  if (int === "0" && frac === "") return { negative: false, int: "0", frac: "" };
  return { negative, int, frac };
}

function compareMagnitudes(a: DecimalParts, b: DecimalParts): -1 | 0 | 1 {
  if (a.int.length !== b.int.length) return a.int.length < b.int.length ? -1 : 1;
  if (a.int !== b.int) return a.int < b.int ? -1 : 1;
  const width = Math.max(a.frac.length, b.frac.length);
  const aFrac = a.frac.padEnd(width, "0");
  const bFrac = b.frac.padEnd(width, "0");
  if (aFrac === bFrac) return 0;
  return aFrac < bFrac ? -1 : 1;
}

function compareParts(a: DecimalParts, b: DecimalParts): -1 | 0 | 1 {
  if (a.negative !== b.negative) return a.negative ? -1 : 1;
  const magnitude = compareMagnitudes(a, b);
  if (a.negative) return magnitude === 0 ? 0 : magnitude === 1 ? -1 : 1;
  return magnitude;
}

/**
 * Compare two decimal values numerically at arbitrary precision.
 * Returns null when either side is not a plain decimal.
 */
export function compareDecimals(
  a: string | number | bigint,
  b: string | number | bigint
): -1 | 0 | 1 | null {
  const pa = parseDecimal(a);
  const pb = parseDecimal(b);
  if (!pa || !pb) return null;
  return compareParts(pa, pb);
}

/** Numeric equality between decimal values of any supported representation. */
export function decimalEquals(
  a: string | number | bigint,
  b: string | number | bigint
): boolean {
  return compareDecimals(a, b) === 0;
}

/** True when the value is a 0x-prefixed 40-hex-digit address shape. */
export function isAddressLike(value: unknown): value is string {
  return typeof value === "string" && ADDRESS_RE.test(value);
}

/** Case-insensitive equality between two address-shaped strings. */
export function addressEquals(a: unknown, b: unknown): boolean {
  return (
    isAddressLike(a) &&
    isAddressLike(b) &&
    a.toLowerCase() === b.toLowerCase()
  );
}

/**
 * Scalar equality for decoded chain values:
 * - when either side is a bigint or number, both sides compare as decimals
 *   (a non-decimal other side never matches);
 * - two strings compare checksum-insensitively when both are addresses,
 *   otherwise exactly;
 * - booleans and null compare by identity.
 */
export function chainScalarEquals(a: unknown, b: unknown): boolean {
  if (
    typeof a === "bigint" ||
    typeof a === "number" ||
    typeof b === "bigint" ||
    typeof b === "number"
  ) {
    const pa =
      typeof a === "string" || typeof a === "number" || typeof a === "bigint"
        ? parseDecimal(a)
        : null;
    const pb =
      typeof b === "string" || typeof b === "number" || typeof b === "bigint"
        ? parseDecimal(b)
        : null;
    return pa !== null && pb !== null && compareParts(pa, pb) === 0;
  }
  if (typeof a === "string" && typeof b === "string") {
    if (isAddressLike(a) && isAddressLike(b)) {
      return a.toLowerCase() === b.toLowerCase();
    }
    return a === b;
  }
  return a === b;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Structural equality over decoded call results — arrays element by element,
 * tuple objects key by key, leaves by `chainScalarEquals`.
 */
export function chainValueEquals(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    return a.every((item, index) => chainValueEquals(item, b[index]));
  }
  if (isPlainObject(a) || isPlainObject(b)) {
    if (!isPlainObject(a) || !isPlainObject(b)) return false;
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every(
      (key) => key in b && chainValueEquals(a[key], b[key])
    );
  }
  return chainScalarEquals(a, b);
}

/**
 * Convert a decoded chain value into JSON-safe evidence: bigints become
 * decimal strings, nested arrays and tuple objects convert recursively.
 */
export function normalizeChainValue(value: unknown): JsonValue {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : String(value);
  }
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map(normalizeChainValue);
  if (typeof value === "object") {
    const out: Record<string, JsonValue> = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = normalizeChainValue(entry);
    }
    return out;
  }
  return String(value);
}

/** Human-readable form for assertion messages and evidence display. */
export function formatChainValue(value: unknown): string {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "string") return value;
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    value === null ||
    value === undefined
  ) {
    return String(value);
  }
  return JSON.stringify(normalizeChainValue(value));
}
