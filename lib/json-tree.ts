import {
  isLosslessNumber,
  parseJsonLossless,
  stringifyJsonLossless,
  LosslessNumber,
} from "./json";

export type BodyNode = {
  /** Dot path inside the body JSON, e.g. "nonce" or "params.amount". */
  jsonPath: string;
  /** Raw display value (exact digits for numbers). */
  raw: string;
  jsonType: "string" | "number" | "boolean" | "null";
};

export type BodyTree =
  | { ok: true; nodes: BodyNode[] }
  | { ok: false; error: string };

function walk(value: unknown, prefix: string, out: BodyNode[]) {
  if (value === null) {
    out.push({ jsonPath: prefix, raw: "null", jsonType: "null" });
  } else if (isLosslessNumber(value)) {
    out.push({ jsonPath: prefix, raw: value.toString(), jsonType: "number" });
  } else if (Array.isArray(value)) {
    value.forEach((item, i) =>
      walk(item, prefix ? `${prefix}.${i}` : String(i), out)
    );
  } else if (typeof value === "object") {
    for (const [key, v] of Object.entries(value)) {
      walk(v, prefix ? `${prefix}.${key}` : key, out);
    }
  } else if (typeof value === "string") {
    out.push({ jsonPath: prefix, raw: value, jsonType: "string" });
  } else if (typeof value === "boolean") {
    out.push({ jsonPath: prefix, raw: String(value), jsonType: "boolean" });
  } else if (typeof value === "number") {
    out.push({ jsonPath: prefix, raw: String(value), jsonType: "number" });
  }
}

/** Parse an endpoint body into flat editable leaves (lossless numbers). */
export function parseBodyTree(text: string): BodyTree {
  if (!text.trim()) return { ok: true, nodes: [] };
  try {
    const parsed = parseJsonLossless(text);
    const nodes: BodyNode[] = [];
    walk(parsed, "", nodes);
    return { ok: true, nodes };
  } catch {
    return { ok: false, error: "Body is not valid JSON." };
  }
}

function coerceRaw(raw: string, previous: unknown): unknown {
  const trimmed = raw.trim();
  // Keep the slot's number-ness when the new value still looks numeric;
  // numeric strings dropped onto string slots stay strings.
  const wasNumber = isLosslessNumber(previous) || typeof previous === "number";
  if (wasNumber && /^-?\d+(\.\d+)?$/.test(trimmed)) {
    return new LosslessNumber(trimmed);
  }
  if (typeof previous === "boolean" && (trimmed === "true" || trimmed === "false")) {
    return trimmed === "true";
  }
  if (previous === null && /^-?\d+$/.test(trimmed)) {
    return new LosslessNumber(trimmed);
  }
  return raw;
}

/**
 * Set one leaf in the body text and re-serialize byte-faithfully (uint256
 * values stay unquoted with exact digits).
 */
export function setBodyPath(
  text: string,
  jsonPath: string,
  raw: string
): string {
  const parsed = parseJsonLossless(text.trim() ? text : "{}");
  const segments = jsonPath.split(".");
  let cursor = parsed as Record<string, unknown> | unknown[];
  for (let i = 0; i < segments.length - 1; i++) {
    const key = segments[i];
    cursor = (
      Array.isArray(cursor) ? cursor[Number(key)] : cursor[key]
    ) as Record<string, unknown> | unknown[];
    if (cursor === undefined || cursor === null) {
      throw new Error(`Path "${jsonPath}" not found in body.`);
    }
  }
  const last = segments.at(-1)!;
  if (Array.isArray(cursor)) {
    cursor[Number(last)] = coerceRaw(raw, cursor[Number(last)]);
  } else {
    cursor[last] = coerceRaw(raw, cursor[last]);
  }
  return stringifyJsonLossless(parsed);
}
