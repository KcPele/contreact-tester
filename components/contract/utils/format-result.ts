/** JSON.stringify that survives bigints (rendered as decimal strings). */
export function stringifyResult(value: unknown, pretty = true): string {
  return JSON.stringify(
    value,
    (_key, v) => (typeof v === "bigint" ? v.toString() : v),
    pretty ? 2 : undefined
  );
}

/** Human-friendly rendering of a contract read result. */
export function formatResult(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  return stringifyResult(value);
}

/** Extract a readable message from viem/wagmi errors. */
export function formatCallError(error: unknown): string {
  if (error && typeof error === "object") {
    type ViemishError = {
      shortMessage?: string;
      message?: string;
      metaMessages?: string[];
      cause?: unknown;
    };
    const e = error as ViemishError;

    // The deepest cause usually carries the most specific message
    // (e.g. the revert reason or custom error signature).
    let best = e.shortMessage ?? e.message ?? "Call failed";
    let cursor: unknown = e;
    for (let depth = 0; depth < 6 && cursor && typeof cursor === "object"; depth++) {
      const c = cursor as ViemishError;
      if (typeof c.shortMessage === "string") best = c.shortMessage;
      cursor = c.cause;
    }

    // Surface a reason/error detail line from metaMessages when present.
    const detail = (e.metaMessages ?? [])
      .map((m) => m.trim())
      .find((m) => /^(error|reason|custom error|0x)/i.test(m));
    if (detail && !best.includes(detail)) {
      return `${best} — ${detail}`;
    }
    return best;
  }
  return String(error);
}
