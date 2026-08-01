import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { authorize } from "@/lib/auth/authorize";
import {
  grantProductionApproval,
  readProductionApprovals,
} from "@/lib/testing/approvals-store";
import { classifyTarget } from "@/lib/testing/environment-policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Production approvals.
 *
 * Granting one is deliberately narrow: it names a single base URL and expires.
 * A blanket, non-expiring "yes to production" is indistinguishable from having
 * no gate at all.
 */

const grantSchema = z.strictObject({
  backendId: z.string().trim().min(1).max(160),
  baseUrl: z.string().url(),
  reason: z.string().trim().min(1).max(500),
});

export async function GET() {
  const authorized = await authorize("read", "Run");
  if (!authorized.ok) return authorized.response;
  return jsonOk({
    approvals: await readProductionApprovals(authorized.context.session.teamId),
  });
}

export async function POST(request: Request) {
  const authorized = await authorize("approve-production", "Run");
  if (!authorized.ok) return authorized.response;
  const { session } = authorized.context;

  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return jsonError("Invalid JSON request body", 400);
  }
  const parsed = grantSchema.safeParse(value);
  if (!parsed.success) return jsonError("Invalid approval request", 400);

  const assessment = classifyTarget(parsed.data.baseUrl);
  if (!assessment.requiresApproval) {
    // Approving a target that needs no approval would create a record implying
    // a decision nobody had to make.
    return jsonError(`That target needs no approval: ${assessment.reason}`, 400);
  }

  const approval = await grantProductionApproval(session, parsed.data);
  return jsonOk({ approval });
}
