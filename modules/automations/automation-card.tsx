"use client";

import Link from "next/link";
import { GitBranch, Play, Timer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { AUTOMATION_TYPE_META, type Automation } from "@/lib/automations/types";
import { relativeTime } from "@/modules/audits/utils/format";
import { INTERVAL_OPTIONS, TYPE_ICON } from "./utils/type-icons";
import { RunStatusBadge } from "./run-status-badge";

type Props = {
  automation: Automation;
  canManage: boolean;
  running: boolean;
  onRun: () => void;
  onToggle: (enabled: boolean) => void;
};

function intervalLabel(minutes: number) {
  return INTERVAL_OPTIONS.find((option) => option.value === minutes)?.label ?? `Every ${minutes} min`;
}

export function AutomationCard({ automation, canManage, running, onRun, onToggle }: Props) {
  const Icon = TYPE_ICON[automation.config.type];
  const { schedule, github } = automation.triggers;
  return (
    <Card className="transition-colors hover:border-brass/40">
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <Link href={`/automations/${automation.id}`} className="flex min-w-0 flex-1 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md border bg-muted"><Icon className="size-4 text-brass" /></span>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2 font-medium">
              <span className="truncate">{automation.name}</span>
              <RunStatusBadge status={automation.lastStatus} />
            </span>
            <span className="block text-xs text-muted-foreground">{AUTOMATION_TYPE_META[automation.config.type].label} · last run {relativeTime(automation.lastRunAt)}</span>
            <span className="mt-1.5 flex flex-wrap gap-1.5">
              {schedule.enabled ? <Badge variant="secondary" className="gap-1"><Timer className="size-3" /> {intervalLabel(schedule.intervalMinutes)}</Badge> : null}
              {github.enabled ? <Badge variant="secondary" className="gap-1"><GitBranch className="size-3" /> {github.branches.length ? github.branches.join(", ") : "any branch"}</Badge> : null}
              {!schedule.enabled && !github.enabled ? <Badge variant="outline">manual only</Badge> : null}
            </span>
          </span>
        </Link>
        <div className="flex items-center gap-3 self-end sm:self-auto">
          <Switch checked={automation.enabled} onCheckedChange={onToggle} disabled={!canManage} aria-label={automation.enabled ? "Disable automation" : "Enable automation"} />
          <Button variant="outline" size="sm" onClick={onRun} disabled={running || !canManage}>
            {running ? <Spinner /> : <Play />} Run now
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
