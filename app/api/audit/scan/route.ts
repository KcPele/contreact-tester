import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireSession } from "@/lib/auth/guards";
import { isRateLimited, rateLimitKey } from "@/lib/auth/rate-limit";
import { runBackendScan } from "@/lib/audit/backend-scan";
import { backendScanRequestSchema } from "@/lib/audit/schemas";
import { createNodeProber } from "@/lib/audit/server/node-prober";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Runs an authorised, non-destructive security scan over the given endpoints. */
export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);
  if (isRateLimited(rateLimitKey(request, `audit-scan:${session.userId}`))) {
    return jsonError("Too many scans — try again in a few minutes", 429);
  }
  const parsed = backendScanRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonError("Invalid scan request. Confirm you are authorised to test the target.", 400);
  }
  const report = await runBackendScan({
    ...parsed.data,
    prober: createNodeProber(),
  });
  return jsonOk(report);
}
