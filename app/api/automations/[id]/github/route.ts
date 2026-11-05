import { jsonError, jsonOk } from "@/lib/api-helpers";
import { authorize } from "@/lib/auth/authorize";
import { githubActionsWorkflow } from "@/lib/automations/github";
import { secretFor } from "@/lib/automations/server/secret";
import { getAutomation } from "@/lib/automations/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Webhook URL, secret and an Actions workflow for wiring a repository up. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authorized = await authorize("update", "Automation");
  if (!authorized.ok) return authorized.response;
  const { id } = await params;
  const automation = await getAutomation(id, authorized.context.session.teamId);
  if (!automation) return jsonError("Automation not found", 404);
  const secret = secretFor(automation);
  if (!secret) return jsonError("Set AUTOMATION_SECRET_KEY (16+ chars) on the server to enable GitHub triggers", 503);
  const origin = process.env.PUBLIC_APP_URL?.replace(/\/$/, "") ?? new URL(request.url).origin;
  const endpoint = `${origin}/api/automations/github/${automation.id}`;
  return jsonOk({
    endpoint,
    secret,
    secretName: "CT_AUTOMATION_SECRET",
    events: ["push"],
    contentType: "application/json",
    workflow: githubActionsWorkflow({
      name: automation.name,
      endpoint,
      branches: automation.triggers.github.branches,
      secretName: "CT_AUTOMATION_SECRET",
    }),
  });
}
