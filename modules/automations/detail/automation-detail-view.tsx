"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Pencil, Play, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import type { AuditReport } from "@/lib/audit/types";
import { AUTOMATION_TYPE_META, withoutConsent, type AutomationRun } from "@/lib/automations/types";
import { ReportView } from "@/modules/audits/report/report-view";
import { AutomationDialog } from "../form/automation-dialog";
import { useAutomationRuns } from "../hooks/use-automation-detail";
import { useAutomations } from "../hooks/use-automations";
import { RunStatusBadge } from "../run-status-badge";
import { GithubSetupPanel } from "./github-setup-panel";
import { RunHistory } from "./run-history";
import { RunTrend } from "./run-trend";

export function AutomationDetailView({ id }: { id: string }) {
  const router = useRouter();
  const automations = useAutomations();
  const runs = useAutomationRuns(id);
  const [selected, setSelected] = useState<AutomationRun | null>(null);
  const automation = automations.automations.find((entry) => entry.id === id);

  if (automations.loading) return <div className="mx-auto max-w-screen-xl px-4 py-10"><Skeleton className="h-96 w-full" /></div>;
  if (!automation) {
    return (
      <div className="mx-auto max-w-screen-xl px-4 py-10 text-sm text-muted-foreground">
        Automation not found. <Link href="/automations" className="underline">Back to automations</Link>
      </div>
    );
  }
  const latestWithReport = selected ?? runs.data?.find((run) => run.report);
  const report = latestWithReport?.report as AuditReport | undefined;

  return (
    <div className="mx-auto flex max-w-screen-xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <header className="flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <Link href="/automations" className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3" /> Automations</Link>
          <h1 className="flex flex-wrap items-center gap-3 font-heading text-3xl font-semibold">{automation.name} <RunStatusBadge status={automation.lastStatus} /></h1>
          <p className="text-sm text-muted-foreground">{AUTOMATION_TYPE_META[automation.config.type].label}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="icon" aria-label="Delete automation" disabled={!automations.canManage} onClick={() => automations.remove.mutate(id, { onSuccess: () => router.push("/automations") })}><Trash2 /></Button>
          <AutomationDialog
            initial={automation}
            trigger={<Button variant="outline" disabled={!automations.canManage}><Pencil /> Edit</Button>}
            saving={automations.update.isPending}
            onSave={(input) => automations.update.mutateAsync({ id, patch: withoutConsent(input) })}
          />
          <Button onClick={() => automations.run.mutate(id)} disabled={automations.run.isPending || !automations.canManage}>
            {automations.run.isPending ? <Spinner /> : <Play />} Run now
          </Button>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <RunTrend runs={runs.data ?? []} />
          <RunHistory runs={runs.data ?? []} selectedId={selected?.id} onSelect={setSelected} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <GithubSetupPanel
            automationId={id}
            enabled={automation.triggers.github.enabled}
            rotating={automations.update.isPending}
            onRotate={() => automations.update.mutate({ id, patch: { rotateSecret: true } })}
          />
        </div>
      </div>
      {report ? <ReportView report={report} /> : null}
    </div>
  );
}
