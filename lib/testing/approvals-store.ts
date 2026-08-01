import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { auditEvents } from "@/lib/db/schema";
import type { VerifiedSession } from "@/lib/auth/guards";
import { recordAudit } from "@/lib/auth/audit";
import {
  PRODUCTION_APPROVAL_TTL_MS,
  type ProductionApproval,
} from "./environment-policy";

/**
 * Production approvals, stored as audit events rather than as their own table.
 *
 * An approval *is* an audit fact — who allowed what, when, and why — so keeping
 * it anywhere else would mean maintaining two records of the same decision and
 * eventually having them disagree. Reading approvals is then a query over the
 * audit trail, which also means an approval can never be granted without
 * leaving a trace.
 */

const APPROVAL_ACTION = "approve-production";

type ApprovalDetail = {
  baseUrl?: unknown;
  backendId?: unknown;
  expiresAt?: unknown;
};

export async function grantProductionApproval(
  session: VerifiedSession,
  input: { backendId: string; baseUrl: string; reason: string; now?: Date }
): Promise<ProductionApproval> {
  const now = input.now ?? new Date();
  const approval: ProductionApproval = {
    id: `approval-${now.getTime()}`,
    backendId: input.backendId,
    baseUrl: input.baseUrl,
    approvedBy: session.email,
    approvedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + PRODUCTION_APPROVAL_TTL_MS).toISOString(),
    reason: input.reason,
  };
  await recordAudit(session, {
    action: APPROVAL_ACTION,
    subject: "Run",
    subjectId: input.backendId,
    outcome: "allowed",
    reason: input.reason,
    detail: {
      baseUrl: approval.baseUrl,
      backendId: approval.backendId,
      expiresAt: approval.expiresAt,
    },
  });
  return approval;
}

/**
 * Live approvals for a team.
 *
 * Expired entries are filtered here rather than deleted: the audit trail keeps
 * the fact that an approval was once granted, while the gate only honours the
 * ones still inside their window.
 */
export async function readProductionApprovals(
  teamId: string,
  now: Date = new Date()
): Promise<ProductionApproval[]> {
  const rows = await db
    .select()
    .from(auditEvents)
    .where(and(eq(auditEvents.teamId, teamId), eq(auditEvents.action, APPROVAL_ACTION)))
    .orderBy(desc(auditEvents.createdAt))
    .limit(200);

  return rows.flatMap((row) => {
    const detail = (row.detail ?? {}) as ApprovalDetail;
    if (
      typeof detail.baseUrl !== "string" ||
      typeof detail.backendId !== "string" ||
      typeof detail.expiresAt !== "string"
    ) {
      return [];
    }
    if (Date.parse(detail.expiresAt) <= now.getTime()) return [];
    return [
      {
        id: row.id,
        backendId: detail.backendId,
        baseUrl: detail.baseUrl,
        approvedBy: row.actorEmail,
        approvedAt: (row.createdAt ?? now).toISOString(),
        expiresAt: detail.expiresAt,
        reason: row.reason ?? "",
      },
    ];
  });
}
