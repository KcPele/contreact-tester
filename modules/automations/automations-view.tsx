"use client";

import Link from "next/link";
import { LogIn, Plus, Workflow } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { AutomationCard } from "./automation-card";
import { AutomationDialog } from "./form/automation-dialog";
import { useAutomations } from "./hooks/use-automations";
import { AutomationsSummary } from "./automations-summary";

export function AutomationsView() {
  const automations = useAutomations();
  const createButton = (
    <AutomationDialog
      trigger={<Button disabled={!automations.canManage}><Plus /> New automation</Button>}
      saving={automations.create.isPending}
      onSave={(input) => automations.create.mutateAsync(input)}
    />
  );

  return (
    <div className="mx-auto flex max-w-screen-xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <header className="flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Continuous auditing</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold sm:text-4xl">Automations</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Security scans, frontend audits, uptime, TLS and header checks that run on a schedule or on every GitHub push.</p>
        </div>
        {automations.unauthenticated ? null : createButton}
      </header>

      {automations.unauthenticated ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><LogIn /></EmptyMedia>
            <EmptyTitle>Sign in to use automations</EmptyTitle>
            <EmptyDescription>Automations run on the server for your team, so they need an account. On-demand audits work without one.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent><Button asChild><Link href="/login">Sign in</Link></Button></EmptyContent>
        </Empty>
      ) : automations.error ? <Alert variant="destructive"><AlertDescription>{automations.error.message}</AlertDescription></Alert> : automations.loading ? (
        <Skeleton className="h-40 w-full" />
      ) : automations.automations.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Workflow /></EmptyMedia>
            <EmptyTitle>No automations yet</EmptyTitle>
            <EmptyDescription>Schedule a backend scan, watch your security headers, or run a frontend audit on every push to main.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{createButton}</EmptyContent>
        </Empty>
      ) : (
        <>
          <AutomationsSummary automations={automations.automations} />
          <div className="flex flex-col gap-3">
            {automations.automations.map((automation) => (
              <AutomationCard
                key={automation.id}
                automation={automation}
                canManage={automations.canManage}
                running={automations.run.isPending && automations.run.variables === automation.id}
                onRun={() => automations.run.mutate(automation.id)}
                onToggle={(enabled) => automations.update.mutate({ id: automation.id, patch: { enabled } })}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
