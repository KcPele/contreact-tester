import { jsonError, jsonOk } from "@/lib/api-helpers";
import { authorize } from "@/lib/auth/authorize";
import { getAutomation, listAutomationRuns } from "@/lib/automations/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authorized = await authorize("read", "Automation");
  if (!authorized.ok) return authorized.response;
  const { id } = await params;
  const teamId = authorized.context.session.teamId;
  if (!(await getAutomation(id, teamId))) return jsonError("Automation not found", 404);
  const withReports = new URL(request.url).searchParams.get("reports") === "1";
  return jsonOk({ runs: await listAutomationRuns(id, teamId, { withReports }) });
}
