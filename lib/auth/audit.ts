import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { auditEvents } from "@/lib/db/schema";
import type { AppAction, AppSubject } from "./abilities";
import type { VerifiedSession } from "./guards";

/**
 * The record of who was allowed to do what, and who was not.
 *
 * **Refusals are recorded too**, and are the more useful half: a repeated denial
 * is either a permission that needs granting or somebody probing, and neither is
 * visible if only successes are written.
 *
 * Writing is server-only and never fails the operation it describes. An audit
 * store that can block a deploy becomes a reason to disable auditing.
 */

export type AuditOutcome = "allowed" | "denied";

export type AuditEntry = {
  action: AppAction | string;
  subject: AppSubject | string;
  subjectId?: string;
  outcome: AuditOutcome;
  reason?: string;
  detail?: unknown;
};

export async function recordAudit(
  session: VerifiedSession,
  entry: AuditEntry
): Promise<void> {
  try {
    await db.insert(auditEvents).values({
      teamId: session.teamId,
      userId: session.userId,
      actorEmail: session.email,
      actorRole: session.role,
      action: String(entry.action),
      subject: String(entry.subject),
      subjectId: entry.subjectId ?? null,
      outcome: entry.outcome,
      reason: entry.reason ?? null,
      detail: entry.detail === undefined ? null : (entry.detail as object),
    });
  } catch {
    // An audit write must never break the request it describes. A failure here
    // is a storage problem, not a reason to reject an authorised action.
  }
}

export type AuditRecord = {
  id: string;
  at: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  subject: string;
  subjectId?: string;
  outcome: AuditOutcome;
  reason?: string;
};

export async function readAudit(input: {
  teamId: string;
  limit?: number;
  outcome?: AuditOutcome;
}): Promise<AuditRecord[]> {
  const rows = await db
    .select()
    .from(auditEvents)
    .where(
      input.outcome
        ? and(eq(auditEvents.teamId, input.teamId), eq(auditEvents.outcome, input.outcome))
        : eq(auditEvents.teamId, input.teamId)
    )
    .orderBy(desc(auditEvents.createdAt))
    .limit(Math.min(input.limit ?? 200, 500));

  return rows.map((row) => ({
    id: row.id,
    at: row.createdAt?.getTime() ?? Date.now(),
    actorEmail: row.actorEmail,
    actorRole: row.actorRole,
    action: row.action,
    subject: row.subject,
    ...(row.subjectId ? { subjectId: row.subjectId } : {}),
    outcome: row.outcome as AuditOutcome,
    ...(row.reason ? { reason: row.reason } : {}),
  }));
}
