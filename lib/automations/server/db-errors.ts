import { jsonError } from "@/lib/api-helpers";

/** Postgres "undefined_table" — the schema was never pushed. */
export function isMissingTable(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; current && depth < 4; depth += 1) {
    if ((current as { code?: unknown }).code === "42P01") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** Turns storage failures into a response the UI can explain. */
export function storageErrorResponse(error: unknown) {
  if (isMissingTable(error)) {
    return jsonError("Automations storage is not set up yet — run `pnpm db:push` on the server.", 503);
  }
  return jsonError("Automations storage is unavailable.", 500);
}
