import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { automationRuns, automations } from "@/lib/db/schema";
import {
  automationConfigSchema,
  automationNotifySchema,
  automationTriggersSchema,
  type Automation,
  type AutomationInput,
  type AutomationRun,
  type AutomationStatus,
} from "../types";

const RUNS_KEPT = 50;

type Row = typeof automations.$inferSelect;

export type StoredAutomation = Automation & { teamId: string; secretVersion: number };

function toAutomation(row: Row): StoredAutomation | null {
  const config = automationConfigSchema.safeParse(row.config);
  const triggers = automationTriggersSchema.safeParse(row.triggers);
  const notify = automationNotifySchema.safeParse(row.notify);
  if (!config.success || !triggers.success || !notify.success) return null;
  return {
    id: row.id,
    teamId: row.teamId,
    name: row.name,
    ...(row.description ? { description: row.description } : {}),
    enabled: row.enabled,
    config: config.data,
    triggers: triggers.data,
    notify: notify.data,
    state: (row.state as Record<string, unknown>) ?? {},
    secretVersion: row.secretVersion,
    ...(row.lastRunAt ? { lastRunAt: row.lastRunAt.toISOString() } : {}),
    ...(row.lastStatus ? { lastStatus: row.lastStatus as AutomationStatus } : {}),
    consecutiveFailures: row.consecutiveFailures,
    createdBy: row.createdBy,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
  };
}

/** Strips server-only fields before sending an automation to the browser. */
export function toPublic(automation: StoredAutomation): Automation {
  const copy: Partial<StoredAutomation> = { ...automation };
  delete copy.teamId;
  delete copy.secretVersion;
  return copy as Automation;
}

const present = <T,>(value: T | null): value is T => value !== null;

export async function listAutomations(teamId?: string): Promise<StoredAutomation[]> {
  const rows = await db
    .select()
    .from(automations)
    .where(teamId ? eq(automations.teamId, teamId) : undefined)
    .orderBy(desc(automations.createdAt))
    .limit(500);
  return rows.map(toAutomation).filter(present);
}

export async function getAutomation(id: string, teamId?: string): Promise<StoredAutomation | null> {
  const [row] = await db
    .select()
    .from(automations)
    .where(teamId ? and(eq(automations.id, id), eq(automations.teamId, teamId)) : eq(automations.id, id))
    .limit(1);
  return row ? toAutomation(row) : null;
}

export async function createAutomation(teamId: string, createdBy: string, input: AutomationInput) {
  const [row] = await db
    .insert(automations)
    .values({
      teamId,
      createdBy,
      name: input.name,
      description: input.description ?? null,
      type: input.config.type,
      enabled: input.enabled,
      config: input.config,
      triggers: input.triggers,
      notify: input.notify,
    })
    .returning();
  return row ? toAutomation(row) : null;
}

export async function updateAutomation(
  id: string,
  teamId: string,
  patch: Partial<Pick<AutomationInput, "name" | "description" | "enabled" | "config" | "triggers" | "notify">> & {
    rotateSecret?: boolean;
    resetState?: boolean;
    secretVersion?: number;
  }
) {
  const { rotateSecret, resetState, secretVersion, ...fields } = patch;
  const [row] = await db
    .update(automations)
    .set({
      ...fields,
      ...(fields.config ? { type: fields.config.type, state: {} } : {}),
      ...(resetState ? { state: {} } : {}),
      ...(rotateSecret && secretVersion !== undefined ? { secretVersion: secretVersion + 1 } : {}),
    })
    .where(and(eq(automations.id, id), eq(automations.teamId, teamId)))
    .returning();
  return row ? toAutomation(row) : null;
}

export async function deleteAutomation(id: string, teamId: string): Promise<boolean> {
  const rows = await db
    .delete(automations)
    .where(and(eq(automations.id, id), eq(automations.teamId, teamId)))
    .returning({ id: automations.id });
  return rows.length > 0;
}

export async function recordAutomationRun(
  automation: StoredAutomation,
  run: Omit<AutomationRun, "id" | "automationId">,
  nextState?: Record<string, unknown>
): Promise<AutomationRun> {
  const failures = run.status === "passed" ? 0 : automation.consecutiveFailures + 1;
  await db
    .update(automations)
    .set({
      lastRunAt: new Date(run.startedAt),
      lastStatus: run.status,
      consecutiveFailures: failures,
      ...(nextState ? { state: nextState } : {}),
    })
    .where(eq(automations.id, automation.id));
  const [row] = await db
    .insert(automationRuns)
    .values({
      automationId: automation.id,
      teamId: automation.teamId,
      trigger: run.trigger,
      status: run.status,
      summary: run.summary.slice(0, 2_000),
      metrics: run.metrics,
      commit: run.commit ?? null,
      report: run.report ?? null,
      durationMs: run.durationMs,
      startedAt: new Date(run.startedAt),
    })
    .returning({ id: automationRuns.id });

  // Keep history bounded.
  const stale = await db
    .select({ id: automationRuns.id })
    .from(automationRuns)
    .where(eq(automationRuns.automationId, automation.id))
    .orderBy(desc(automationRuns.startedAt))
    .offset(RUNS_KEPT);
  if (stale.length) {
    await db.delete(automationRuns).where(inArray(automationRuns.id, stale.map((entry) => entry.id)));
  }
  return { ...run, id: row?.id ?? "", automationId: automation.id };
}

export async function listAutomationRuns(automationId: string, teamId: string, options: { withReports?: boolean } = {}): Promise<AutomationRun[]> {
  const rows = await db
    .select()
    .from(automationRuns)
    .where(and(eq(automationRuns.automationId, automationId), eq(automationRuns.teamId, teamId)))
    .orderBy(desc(automationRuns.startedAt))
    .limit(RUNS_KEPT);
  return rows.map((row) => ({
    id: row.id,
    automationId: row.automationId,
    trigger: row.trigger as AutomationRun["trigger"],
    status: row.status as AutomationStatus,
    summary: row.summary,
    metrics: (row.metrics as AutomationRun["metrics"]) ?? {},
    ...(row.commit ? { commit: row.commit as AutomationRun["commit"] } : {}),
    ...(options.withReports && row.report ? { report: row.report } : {}),
    startedAt: (row.startedAt ?? new Date()).toISOString(),
    durationMs: row.durationMs,
  }));
}
