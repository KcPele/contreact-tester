"use client";

import { CalendarClock, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Switch } from "@/components/ui/switch";
import {
  SCHEDULE_INTERVAL_LIMITS,
  type MonitoringSummary,
  type RunSchedule,
} from "@/lib/testing/scheduling";

/**
 * Suites running on a clock, and whether they actually are.
 *
 * The status that matters most is **stale**: a schedule that stopped running
 * keeps its last green result forever, so a monitor that showed only
 * pass/fail would report health it has not measured. Uptime excludes stale
 * schedules for the same reason.
 */

const STATUS_STYLES: Record<string, string> = {
  passing: "border-success/40 bg-success/10 text-success",
  failing: "bg-destructive/10 text-destructive",
  stale: "bg-destructive/10 text-destructive",
  "never-run": "bg-muted text-muted-foreground",
};

export function SchedulesPanel({
  schedules,
  monitoring,
  canSchedule,
  name,
  onNameChange,
  intervalMinutes,
  onIntervalChange,
  notifyUrl,
  onNotifyUrlChange,
  onCreate,
  creating,
  onToggle,
  onRemove,
}: {
  schedules: readonly RunSchedule[];
  monitoring?: MonitoringSummary;
  canSchedule: boolean;
  name: string;
  onNameChange: (value: string) => void;
  intervalMinutes: number;
  onIntervalChange: (value: number) => void;
  notifyUrl: string;
  onNotifyUrlChange: (value: string) => void;
  onCreate: () => void;
  creating: boolean;
  onToggle: (id: string, enabled: boolean) => void;
  onRemove: (id: string) => void;
}) {
  const health = new Map(
    (monitoring?.schedules ?? []).map((entry) => [entry.scheduleId, entry])
  );

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarClock className="size-4" /> Scheduled runs
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {monitoring ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-heading text-2xl font-semibold tabular-nums">
              {monitoring.uptimeBasisPoints === null
                ? "—"
                : `${(monitoring.uptimeBasisPoints / 100).toFixed(0)}%`}
            </span>
            <span className="text-xs text-muted-foreground">
              {monitoring.passing} passing · {monitoring.failing} failing ·{" "}
              {monitoring.stale} stale
            </span>
          </div>
        ) : null}
        <p className="text-sm text-muted-foreground">
          Runs need an external caller to advance the clock — a platform cron or a CI job hitting
          the tick endpoint. A schedule that stops being called shows as stale rather than
          continuing to report its last result.
        </p>

        {schedules.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing is scheduled for this backend.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {schedules.map((schedule) => {
              const status = health.get(schedule.id);
              return (
                <li
                  key={schedule.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium">{schedule.name}</span>
                      {status ? (
                        <Badge className={STATUS_STYLES[status.status] ?? ""}>
                          {status.status}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Every {schedule.intervalMinutes} minute(s)
                      {status?.minutesSinceLastRun !== undefined
                        ? ` · last ran ${status.minutesSinceLastRun} minute(s) ago`
                        : " · never run"}
                      {schedule.consecutiveFailures > 0
                        ? ` · ${schedule.consecutiveFailures} failing in a row`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Switch
                      checked={schedule.enabled}
                      onCheckedChange={(enabled) => onToggle(schedule.id, enabled)}
                      aria-label={`Enable ${schedule.name}`}
                      disabled={!canSchedule}
                    />
                    {canSchedule ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => onRemove(schedule.id)}
                        aria-label={`Remove ${schedule.name}`}
                      >
                        <Trash2 />
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {canSchedule ? (
          <div className="flex flex-col gap-2 rounded-lg border p-3">
            <span className="text-xs font-medium text-muted-foreground">Add a schedule</span>
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                value={name}
                onChange={(event) => onNameChange(event.target.value)}
                placeholder="e.g. smoke every hour"
                aria-label="Schedule name"
              />
              <NumberInput
                min={SCHEDULE_INTERVAL_LIMITS.min}
                max={SCHEDULE_INTERVAL_LIMITS.max}
                value={intervalMinutes}
                onValueChange={(value) => onIntervalChange(value ?? 60)}
                aria-label="Interval in minutes"
              />
              <Input
                value={notifyUrl}
                onChange={(event) => onNotifyUrlChange(event.target.value)}
                placeholder="https://hooks.slack.com/... (optional)"
                aria-label="Alert webhook"
                className="sm:col-span-2"
              />
            </div>
            <Button
              type="button"
              className="self-start"
              disabled={name.trim().length === 0 || creating}
              onClick={onCreate}
            >
              Schedule it
            </Button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Only an admin can schedule runs — it commits the team to sending traffic on a timer.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
