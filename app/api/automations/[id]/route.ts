import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { recordAudit } from "@/lib/auth/audit";
import { authorize } from "@/lib/auth/authorize";
import { deleteAutomation, getAutomation, toPublic, updateAutomation } from "@/lib/automations/server/store";
import { automationConfigSchema, automationNotifySchema, automationTriggersSchema } from "@/lib/automations/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchSchema = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(500).optional(),
  enabled: z.boolean().optional(),
  config: automationConfigSchema.optional(),
  triggers: automationTriggersSchema.optional(),
  notify: automationNotifySchema.optional(),
  rotateSecret: z.boolean().optional(),
  resetState: z.boolean().optional(),
});

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const authorized = await authorize("update", "Automation");
  if (!authorized.ok) return authorized.response;
  const { id } = await params;
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid update", 400);
  const { session } = authorized.context;
  const existing = await getAutomation(id, session.teamId);
  if (!existing) return jsonError("Automation not found", 404);
  const updated = await updateAutomation(id, session.teamId, { ...parsed.data, secretVersion: existing.secretVersion });
  if (!updated) return jsonError("Automation not found", 404);
  await recordAudit(session, { action: "update", subject: "Automation", subjectId: id, outcome: "allowed" });
  return jsonOk({ automation: toPublic(updated) });
}

export async function DELETE(_request: Request, { params }: Context) {
  const authorized = await authorize("delete", "Automation");
  if (!authorized.ok) return authorized.response;
  const { id } = await params;
  const { session } = authorized.context;
  if (!(await deleteAutomation(id, session.teamId))) return jsonError("Automation not found", 404);
  await recordAudit(session, { action: "delete", subject: "Automation", subjectId: id, outcome: "allowed" });
  return jsonOk({ deleted: true });
}
