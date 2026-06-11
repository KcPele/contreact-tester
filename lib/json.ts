import {
  parse as losslessParse,
  stringify as losslessStringify,
  isSafeNumber,
  LosslessNumber,
} from "lossless-json";

/**
 * Parse backend-response JSON without corrupting big integers: numbers that
 * fit in a JS double stay numbers; anything larger (uint256 amounts,
 * deadlines, ids) becomes its exact digit string, so drags and BigInt()
 * coercion keep full precision.
 */
export function parseJsonPreserving(text: string): unknown {
  return losslessParse(text, undefined, (value) =>
    isSafeNumber(value) ? Number(value) : value
  );
}

/**
 * Parse for editing: numbers stay LosslessNumber wrappers so the text can be
 * re-serialized byte-faithfully (used by the endpoint body tree).
 */
export function parseJsonLossless(text: string): unknown {
  return losslessParse(text);
}

export function stringifyJsonLossless(value: unknown, indent = 2): string {
  return (
    losslessStringify(
      value,
      (_key, v) => (typeof v === "bigint" ? new LosslessNumber(v.toString()) : v),
      indent
    ) ?? "null"
  );
}

export { LosslessNumber };

export function isLosslessNumber(value: unknown): value is LosslessNumber {
  return value instanceof LosslessNumber;
}
