import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { runSchedules } from "@/lib/db/schema";
import { DEFAULT_ALERT_RULE, type AlertState } from "./alerting";
import type { RunSchedule } from "./scheduling";

/**
 * Persisted schedules, team-scoped.
 *
 * Alert state lives on the schedule row rather than in a separate table because
 * it is only ever read and written together with it, and splitting them would
 * make "did we already alert about this?" a second query that can disagree.
 */

function toSchedule(row: typeof runSchedules.$inferSelect): RunSchedule {
  return {
    id: row.id,
    backendId: row.backendId,
    name: row.name,
    ...(row.suiteId ? { suiteId: row.suiteId } : {}),
    enabled: row.enabled,
    intervalMinutes: row.intervalMinutes,
    ...(row.notifyUrl ? { notifyUrl: row.notifyUrl } : {}),
    alertRule: {
      id: `rule-${row.id}`,
      name: row.name,
      ...DEFAULT_ALERT_RULE,
      // A schedule that says "always" is asking to hear about every run, so its
      // rule must not also require two consecutive failures.
      consecutiveFailures: row.notifyOn === "always" ? 1 : DEFAULT_ALERT_RULE.consecutiveFailures,
    },
    ...(row.lastRunAt ? { lastRunAt: row.lastRunAt.toISOString() } : {}),
    ...(row.lastStatus === "passed" || row.lastStatus === "failed"
      ? { lastStatus: row.lastStatus }
      : {}),
    consecutiveFailures: row.consecutiveFailures,
    createdBy: row.createdBy,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
  };
}

export async function listSchedules(input: {
  teamId: string;
  backendId?: string;
}): Promise<RunSchedule[]> {
  const rows = await db
    .select()
    .from(runSchedules)
    .where(
      input.backendId
        ? and(eq(runSchedules.teamId, input.teamId), eq(runSchedules.backendId, input.backendId))
        : eq(runSchedules.teamId, input.teamId)
    )
    .orderBy(desc(runSchedules.createdAt))
    .limit(200);
  return rows.map(toSchedule);
}

export async function createSchedule(input: {
  teamId: string;
  backendId: string;
  name: string;
  suiteId?: string;
  intervalMinutes: number;
  notifyUrl?: string;
  notifyOn: "always" | "on-failure";
  createdBy: string;
}): Promise<RunSchedule> {
  const [row] = await db
    .insert(runSchedules)
    .values({
      teamId: input.teamId,
      backendId: input.backendId,
      name: input.name,
      suiteId: input.suiteId ?? null,
      intervalMinutes: input.intervalMinutes,
      notifyUrl: input.notifyUrl ?? null,
      notifyOn: input.notifyOn,
      createdBy: input.createdBy,
    })
    .returning();
  return toSchedule(row);
}

export async function setScheduleEnabled(input: {
  teamId: string;
  id: string;
  enabled: boolean;
}): Promise<boolean> {
  const updated = await db
    .update(runSchedules)
    .set({ enabled: input.enabled })
    .where(and(eq(runSchedules.id, input.id), eq(runSchedules.teamId, input.teamId)))
    .returning({ id: runSchedules.id });
  return updated.length > 0;
}

export async function deleteSchedule(input: {
  teamId: string;
  id: string;
}): Promise<boolean> {
  const deleted = await db
    .delete(runSchedules)
    .where(and(eq(runSchedules.id, input.id), eq(runSchedules.teamId, input.teamId)))
    .returning({ id: runSchedules.id });
  return deleted.length > 0;
}

/**
 * Records the outcome of a tick.
 *
 * `lastRunAt` is written even when the run failed. Advancing the clock only on
 * success would make a permanently failing schedule fire on every tick.
 */
export async function recordScheduleRun(input: {
  teamId: string;
  id: string;
  status: "passed" | "failed";
  state: AlertState;
  now: Date;
}): Promise<void> {
  await db
    .update(runSchedules)
    .set({
      lastRunAt: input.now,
      lastStatus: input.status,
      consecutiveFailures: input.state.consecutiveFailures,
    })
    .where(and(eq(runSchedules.id, input.id), eq(runSchedules.teamId, input.teamId)));
}
