import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireSession } from "@/lib/auth/guards";
import { isRateLimited, rateLimitKey } from "@/lib/auth/rate-limit";
import { runDependencyAudit } from "@/lib/audit/dependencies/dependency-audit";
import { createOsvClient } from "@/lib/audit/dependencies/osv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const requestSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  text: z.string().min(2).max(5 * 1024 * 1024),
});

/** Looks up every locked npm package in OSV.dev. Only names and versions leave the server. */
export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);
  if (isRateLimited(rateLimitKey(request, `audit-deps:${session.userId}`))) {
    return jsonError("Too many audits — try again in a few minutes", 429);
  }
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Paste a lockfile or package.json (max 5 MB).", 400);
  try {
    return jsonOk(await runDependencyAudit({ ...parsed.data, osv: createOsvClient() }));
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Dependency audit failed", 400);
  }
}
