export const BASIS_POINTS_SCALE = 10_000;

export function toNonNegativeSafeInteger(
  value: number | undefined
): number | null {
  if (value === undefined || !Number.isFinite(value)) return null;
  const rounded = Math.max(0, Math.round(value));
  return Number.isSafeInteger(rounded) ? rounded : null;
}

export function roundedIntegerRatio(
  numerator: number,
  denominator: number
): number | null {
  if (
    !Number.isSafeInteger(numerator) ||
    !Number.isSafeInteger(denominator) ||
    denominator <= 0
  ) {
    return null;
  }
  const negative = numerator < 0;
  const absoluteNumerator = BigInt(Math.abs(numerator));
  const divisor = BigInt(denominator);
  const rounded = (absoluteNumerator + divisor / 2n) / divisor;
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return (negative ? -1 : 1) * Number(rounded);
}

export function ratioBasisPoints(
  numerator: number,
  denominator: number
): number | null {
  if (!Number.isSafeInteger(numerator)) return null;
  const scaled = BigInt(numerator) * BigInt(BASIS_POINTS_SCALE);
  if (
    scaled > BigInt(Number.MAX_SAFE_INTEGER) ||
    scaled < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    const negative = scaled < 0n;
    const absolute = negative ? -scaled : scaled;
    if (!Number.isSafeInteger(denominator) || denominator <= 0) return null;
    const divisor = BigInt(denominator);
    const rounded = (absolute + divisor / 2n) / divisor;
    if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    return (negative ? -1 : 1) * Number(rounded);
  }
  return roundedIntegerRatio(Number(scaled), denominator);
}
