import { jsonError, jsonOk } from "@/lib/api-helpers";
import { authorize } from "@/lib/auth/authorize";
import { runAutomationNow } from "@/lib/automations/server/runner";
import { getAutomation } from "@/lib/automations/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authorized = await authorize("run", "Automation");
  if (!authorized.ok) return authorized.response;
  const { id } = await params;
  const automation = await getAutomation(id, authorized.context.session.teamId);
  if (!automation) return jsonError("Automation not found", 404);
  return jsonOk({ run: await runAutomationNow(automation, "manual") });
}
