import { compareCodeUnits } from "./deterministic-order";
import { ratioBasisPoints } from "./analytics-numbers";
import type { AlertRule } from "./alerting";

/**
 * Running a suite on a clock instead of on demand.
 *
 * A Next.js app has no long-lived timer, and pretending otherwise produces a
 * scheduler that works in development and silently stops in production. So the
 * schedule is *stored* and an external caller advances the clock — a platform
 * cron, a CI job, anything that can make one authenticated request.
 *
 * That makes lateness a first-class fact rather than a hidden failure: if
 * nothing ticks, `overdueBy` grows and the monitoring view says so, instead of
 * a dashboard quietly showing stale green.
 */

export type RunSchedule = {
  id: string;
  backendId: string;
  name: string;
  suiteId?: string;
  enabled: boolean;
  /** Interval rather than cron: an interval cannot be mis-typed into silence. */
  intervalMinutes: number;
  notifyUrl?: string;
  alertRule: AlertRule;
  lastRunAt?: string;
  lastStatus?: "passed" | "failed";
  consecutiveFailures: number;
  createdBy: string;
  createdAt: string;
};

export const SCHEDULE_INTERVAL_LIMITS = { min: 5, max: 10_080 } as const;

export type ScheduleDueness = {
  schedule: RunSchedule;
  due: boolean;
  /** Minutes past the intended time. Negative means not yet due. */
  overdueByMinutes: number;
  nextRunAt: string;
  reason: string;
};

export function assessSchedule(schedule: RunSchedule, now: Date): ScheduleDueness {
  const nextRun = schedule.lastRunAt
    ? new Date(Date.parse(schedule.lastRunAt) + schedule.intervalMinutes * 60_000)
    : now;
  const overdueByMinutes = Math.round((now.getTime() - nextRun.getTime()) / 60_000);

  if (!schedule.enabled) {
    return {
      schedule,
      due: false,
      overdueByMinutes,
      nextRunAt: nextRun.toISOString(),
      reason: "Disabled.",
    };
  }
  if (!schedule.lastRunAt) {
    return {
      schedule,
      due: true,
      overdueByMinutes: 0,
      nextRunAt: now.toISOString(),
      reason: "Has never run.",
    };
  }
  return {
    schedule,
    due: overdueByMinutes >= 0,
    overdueByMinutes,
    nextRunAt: nextRun.toISOString(),
    reason:
      overdueByMinutes >= 0
        ? `Due ${overdueByMinutes} minute(s) ago.`
        : `Next run in ${Math.abs(overdueByMinutes)} minute(s).`,
  };
}

/**
 * Which schedules to run on this tick.
 *
 * Bounded on purpose. A tick that fires fifty suites because nothing ticked for
 * a day would take longer than the next tick's interval and never catch up;
 * running the most overdue first and capping the batch keeps the backlog
 * draining in a predictable order.
 */
export function selectDueSchedules(input: {
  schedules: readonly RunSchedule[];
  now: Date;
  maxPerTick?: number;
}): ScheduleDueness[] {
  return input.schedules
    .map((schedule) => assessSchedule(schedule, input.now))
    .filter((entry) => entry.due)
    .sort(
      (left, right) =>
        right.overdueByMinutes - left.overdueByMinutes ||
        compareCodeUnits(left.schedule.id, right.schedule.id)
    )
    .slice(0, input.maxPerTick ?? 5);
}

export type ScheduleHealth = {
  scheduleId: string;
  name: string;
  status: "passing" | "failing" | "never-run" | "stale";
  /** Minutes since the last run, absent when it has never run. */
  minutesSinceLastRun?: number;
  consecutiveFailures: number;
  nextRunAt: string;
};

/**
 * A schedule that has not run in several intervals is **stale**, not passing.
 *
 * This is the failure the whole design has to surface: if nothing is calling
 * the tick endpoint, every schedule keeps its last green status forever and the
 * monitor reports health it has not measured.
 */
export function scheduleHealth(schedule: RunSchedule, now: Date): ScheduleHealth {
  const assessment = assessSchedule(schedule, now);
  if (!schedule.lastRunAt) {
    return {
      scheduleId: schedule.id,
      name: schedule.name,
      status: "never-run",
      consecutiveFailures: schedule.consecutiveFailures,
      nextRunAt: assessment.nextRunAt,
    };
  }
  const minutesSinceLastRun = Math.round(
    (now.getTime() - Date.parse(schedule.lastRunAt)) / 60_000
  );
  const stale = minutesSinceLastRun > schedule.intervalMinutes * 3;
  return {
    scheduleId: schedule.id,
    name: schedule.name,
    status: stale
      ? "stale"
      : schedule.lastStatus === "failed"
        ? "failing"
        : "passing",
    minutesSinceLastRun,
    consecutiveFailures: schedule.consecutiveFailures,
    nextRunAt: assessment.nextRunAt,
  };
}

export type MonitoringSummary = {
  schedules: ScheduleHealth[];
  passing: number;
  failing: number;
  stale: number;
  /** null when nothing has run — never zero. */
  uptimeBasisPoints: number | null;
};

export function summarizeMonitoring(
  schedules: readonly RunSchedule[],
  now: Date
): MonitoringSummary {
  const health = [...schedules]
    .sort((left, right) => compareCodeUnits(left.name, right.name))
    .map((schedule) => scheduleHealth(schedule, now));
  const measured = health.filter((entry) => entry.status === "passing" || entry.status === "failing");
  return {
    schedules: health,
    passing: health.filter((entry) => entry.status === "passing").length,
    failing: health.filter((entry) => entry.status === "failing").length,
    stale: health.filter((entry) => entry.status === "stale").length,
    // Stale schedules are excluded rather than counted as passing: an uptime
    // figure that includes unmeasured schedules is worse than no figure.
    uptimeBasisPoints:
      measured.length === 0
        ? null
        : ratioBasisPoints(
            measured.filter((entry) => entry.status === "passing").length,
            measured.length
          ),
  };
}
