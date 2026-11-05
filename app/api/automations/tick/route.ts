import { timingSafeEqual } from "node:crypto";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { tickAutomations } from "@/lib/automations/server/runner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Advances scheduled automations. Call from a cron with `Authorization: Bearer $SCHEDULER_TOKEN`. */
export async function POST(request: Request) {
  const configured = process.env.SCHEDULER_TOKEN?.trim();
  if (!configured) return jsonError("Scheduling is not configured on this server", 503);
  const header = request.headers.get("authorization") ?? "";
  const supplied = Buffer.from(header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "");
  const expected = Buffer.from(configured);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return jsonError("Invalid scheduler token", 401);
  }
  return jsonOk(await tickAutomations());
}
