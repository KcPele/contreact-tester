import { jsonError, jsonOk } from "@/lib/api-helpers";
import { recordAudit } from "@/lib/auth/audit";
import { authorize } from "@/lib/auth/authorize";
import { createAutomation, listAutomations, toPublic } from "@/lib/automations/server/store";
import { automationInputSchema, type AutomationInput } from "@/lib/automations/types";
import type { VerifiedSession } from "@/lib/auth/guards";
import { storageErrorResponse } from "@/lib/automations/server/db-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PER_TEAM = 100;

export async function GET() {
  const authorized = await authorize("read", "Automation");
  if (!authorized.ok) return authorized.response;
  try {
    const items = await listAutomations(authorized.context.session.teamId);
    return jsonOk({ automations: items.map(toPublic) });
  } catch (error) {
    return storageErrorResponse(error);
  }
}

export async function POST(request: Request) {
  const authorized = await authorize("create", "Automation");
  if (!authorized.ok) return authorized.response;
  const parsed = automationInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid automation", 400);
  }
  const { session } = authorized.context;
  try {
    return await createFor(session, parsed.data);
  } catch (error) {
    return storageErrorResponse(error);
  }
}

async function createFor(session: VerifiedSession, input: AutomationInput) {
  if ((await listAutomations(session.teamId)).length >= MAX_PER_TEAM) {
    return jsonError(`A team can have at most ${MAX_PER_TEAM} automations`, 400);
  }
  const created = await createAutomation(session.teamId, session.email, input);
  if (!created) return jsonError("Could not create the automation", 500);
  await recordAudit(session, { action: "create", subject: "Automation", subjectId: created.id, outcome: "allowed", detail: { type: created.config.type } });
  return jsonOk({ automation: toPublic(created) }, 201);
}
