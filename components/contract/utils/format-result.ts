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
    const e = error as { shortMessage?: string; message?: string };
    return e.shortMessage ?? e.message ?? "Call failed";
  }
  return String(error);
}
