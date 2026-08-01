import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { authorize } from "@/lib/auth/authorize";
import { recordAudit } from "@/lib/auth/audit";
import {
  createSchedule,
  deleteSchedule,
  listSchedules,
  setScheduleEnabled,
} from "@/lib/testing/schedule-store";
import { SCHEDULE_INTERVAL_LIMITS, summarizeMonitoring } from "@/lib/testing/scheduling";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Scheduled runs, and the monitoring view over them.
 *
 * Creating a schedule commits the team to sending traffic on a timer, so it is
 * an audited action rather than a preference — and a webhook URL is validated
 * as https here, not only in the UI, because this route can be called directly.
 */

const createRequestSchema = z.strictObject({
  backendId: z.string().trim().min(1).max(160),
  name: z.string().trim().min(1).max(200),
  suiteId: z.string().trim().min(1).max(160).optional(),
  intervalMinutes: z
    .number()
    .int()
    .min(SCHEDULE_INTERVAL_LIMITS.min)
    .max(SCHEDULE_INTERVAL_LIMITS.max),
  notifyUrl: z
    .string()
    .url()
    .refine((value) => value.startsWith("https://"), "Webhooks must use https")
    .optional(),
  notifyOn: z.enum(["always", "on-failure"]).default("on-failure"),
});

const patchRequestSchema = z.strictObject({
  id: z.string().min(1).max(200),
  enabled: z.boolean(),
});

export async function GET(request: Request) {
  const authorized = await authorize("read", "Run");
  if (!authorized.ok) return authorized.response;
  const backendId = new URL(request.url).searchParams.get("backendId") ?? undefined;
  const schedules = await listSchedules({
    teamId: authorized.context.session.teamId,
    ...(backendId ? { backendId } : {}),
  });
  return jsonOk({
    schedules,
    monitoring: summarizeMonitoring(schedules, new Date()),
  });
}

export async function POST(request: Request) {
  const authorized = await authorize("create", "GatePolicy");
  if (!authorized.ok) return authorized.response;
  const { session } = authorized.context;

  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return jsonError("Invalid JSON request body", 400);
  }
  const parsed = createRequestSchema.safeParse(value);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid schedule", 400);
  }

  const schedule = await createSchedule({
    teamId: session.teamId,
    createdBy: session.email,
    ...parsed.data,
  });
  await recordAudit(session, {
    action: "create",
    subject: "GatePolicy",
    subjectId: schedule.id,
    outcome: "allowed",
    reason: `Scheduled "${schedule.name}" every ${schedule.intervalMinutes} minute(s).`,
  });
  return jsonOk({ schedule });
}

export async function PATCH(request: Request) {
  const authorized = await authorize("update", "GatePolicy");
  if (!authorized.ok) return authorized.response;
  const { session } = authorized.context;

  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return jsonError("Invalid JSON request body", 400);
  }
  const parsed = patchRequestSchema.safeParse(value);
  if (!parsed.success) return jsonError("Invalid schedule update", 400);

  const updated = await setScheduleEnabled({ teamId: session.teamId, ...parsed.data });
  if (!updated) return jsonError("No such schedule", 404);
  await recordAudit(session, {
    action: "update",
    subject: "GatePolicy",
    subjectId: parsed.data.id,
    outcome: "allowed",
    reason: parsed.data.enabled ? "Schedule enabled." : "Schedule disabled.",
  });
  return jsonOk({ updated: true });
}

export async function DELETE(request: Request) {
  const authorized = await authorize("delete", "GatePolicy");
  if (!authorized.ok) return authorized.response;
  const { session } = authorized.context;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return jsonError("A schedule id is required", 400);

  const deleted = await deleteSchedule({ teamId: session.teamId, id });
  if (!deleted) return jsonError("No such schedule", 404);
  await recordAudit(session, {
    action: "delete",
    subject: "GatePolicy",
    subjectId: id,
    outcome: "allowed",
  });
  return jsonOk({ deleted: true });
}
