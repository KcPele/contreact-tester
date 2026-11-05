import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireSession } from "@/lib/auth/guards";
import { isRateLimited, rateLimitKey } from "@/lib/auth/rate-limit";
import { runFrontendAudit } from "@/lib/audit/frontend/frontend-audit";
import { frontendAuditRequestSchema } from "@/lib/audit/schemas";
import { createNodeProber } from "@/lib/audit/server/node-prober";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Audits a deployed frontend (headers, CSP, bundles, exposed files). */
export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);
  if (isRateLimited(rateLimitKey(request, `audit-frontend:${session.userId}`))) {
    return jsonError("Too many audits — try again in a few minutes", 429);
  }
  const parsed = frontendAuditRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid audit request. Confirm you are authorised to test the site.", 400);
  return jsonOk(await runFrontendAudit({ url: parsed.data.url, prober: createNodeProber() }));
}
