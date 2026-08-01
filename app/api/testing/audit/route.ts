import { jsonOk } from "@/lib/api-helpers";
import { authorize } from "@/lib/auth/authorize";
import { readAudit } from "@/lib/auth/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The audit trail. Readable by anyone on the team, because a permission
 * decision that only its beneficiary can see is not accountability.
 */
export async function GET(request: Request) {
  const authorized = await authorize("read", "Team");
  if (!authorized.ok) return authorized.response;
  const outcome = new URL(request.url).searchParams.get("outcome");
  return jsonOk({
    events: await readAudit({
      teamId: authorized.context.session.teamId,
      ...(outcome === "denied" || outcome === "allowed" ? { outcome } : {}),
    }),
  });
}
