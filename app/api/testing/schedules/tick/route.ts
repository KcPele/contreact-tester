import { and, eq } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { runSchedules, testingProjects } from "@/lib/db/schema";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { decideAlert, buildAlertText, type AlertState } from "@/lib/testing/alerting";
import { postNotification } from "@/lib/testing/notifications";
import { listSchedules, recordScheduleRun } from "@/lib/testing/schedule-store";
import { selectDueSchedules } from "@/lib/testing/scheduling";
import { executeControlRun } from "@/lib/testing/control-run";
import { recordTestRun } from "@/lib/testing/ai/evidence-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Advances the clock for scheduled runs.
 *
 * A serverless app has no long-lived timer, so something external calls this —
 * a platform cron, a CI job, anything that can make one request. Being explicit
 * about that is the point: a scheduler that silently stops in production is
 * worse than one that visibly needs a caller.
 *
 * Authenticated by a shared secret rather than a session, because the caller is
 * a machine. Without `SCHEDULER_TOKEN` configured the endpoint refuses outright
 * rather than running unauthenticated.
 */

/** Bounded so one tick cannot outrun the next. */
const MAX_SCHEDULES_PER_TICK = 5;

function authorizedCaller(request: Request): boolean {
  const configured = process.env.SCHEDULER_TOKEN?.trim();
  if (!configured) return false;
  const header = request.headers.get("authorization") ?? "";
  const supplied = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const expected = Buffer.from(configured);
  const actual = Buffer.from(supplied);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export async function POST(request: Request) {
  if (!process.env.SCHEDULER_TOKEN?.trim()) {
    return jsonError("Scheduling is not configured on this server", 503);
  }
  if (!authorizedCaller(request)) return jsonError("Invalid scheduler token", 401);

  // Every team with a stored project is eligible; a schedule cannot run without
  // one, because the project is what defines the cases.
  const projects = await db.select().from(testingProjects);
  const now = new Date();
  const fired: Array<{ scheduleId: string; status: string; alerted: boolean }> = [];

  for (const project of projects) {
    const schedules = await listSchedules({
      teamId: project.teamId,
      backendId: project.backendId,
    });
    const due = selectDueSchedules({ schedules, now, maxPerTick: MAX_SCHEDULES_PER_TICK });

    for (const entry of due) {
      const schedule = entry.schedule;
      const result = await executeControlRun(
        {
          manifest: project.manifest,
          ...(schedule.suiteId ? { suiteId: schedule.suiteId } : {}),
          stopOnFailure: false,
          timeoutMs: 30_000,
        },
        process.env
      );

      if (!result.ok) {
        // A run that could not start is a failure of the schedule, not a
        // silent skip — otherwise a misconfigured target looks healthy.
        const state: AlertState = {
          consecutiveFailures: schedule.consecutiveFailures + 1,
        };
        await recordScheduleRun({
          teamId: project.teamId,
          id: schedule.id,
          status: "failed",
          state,
          now,
        });
        fired.push({ scheduleId: schedule.id, status: "could-not-start", alerted: false });
        continue;
      }

      const [row] = await db
        .select()
        .from(runSchedules)
        .where(
          and(eq(runSchedules.id, schedule.id), eq(runSchedules.teamId, project.teamId))
        )
        .limit(1);
      const state: AlertState = {
        consecutiveFailures: row?.consecutiveFailures ?? schedule.consecutiveFailures,
      };

      const decision = decideAlert({ run: result.run, rule: schedule.alertRule, state, now });
      const status = result.run.failed + result.run.errors > 0 ? "failed" : "passed";

      await recordTestRun({ teamId: project.teamId, run: result.run });
      await recordScheduleRun({
        teamId: project.teamId,
        id: schedule.id,
        status,
        state: decision.nextState,
        now,
      });

      let alerted = false;
      if (decision.send && schedule.notifyUrl) {
        const posted = await postNotification({
          webhookUrl: schedule.notifyUrl,
          text: buildAlertText({ scheduleName: schedule.name, run: result.run, decision }),
        });
        alerted = posted.ok;
      }
      fired.push({ scheduleId: schedule.id, status, alerted });
    }
  }

  return jsonOk({ firedAt: now.toISOString(), fired });
}
