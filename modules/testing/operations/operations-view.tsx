"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { AuditPanel } from "./audit-panel";
import { RunnersPanel } from "./runners-panel";
import { SchedulesPanel } from "./schedules-panel";
import { useOperations } from "./use-operations";

/**
 * Everything that runs without a person watching.
 *
 * Ordered by how often it is looked at: scheduled runs and their health first,
 * runners next, audit last — read when something needs explaining rather than
 * every day.
 */
export function OperationsView({ backendId }: { backendId: string }) {
  const operations = useOperations(backendId);

  if (operations.isLoading) return <Skeleton className="min-h-[24rem] rounded-xl" />;

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-labelledby="operations-title">
      <div>
        <h2 id="operations-title" className="font-heading text-xl font-semibold">
          Operations
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Continuous rather than on-demand: suites on a timer, runners for networks this server
          cannot reach, and a record of every decision that needed permission.
        </p>
      </div>

      <SchedulesPanel
        schedules={operations.schedules}
        monitoring={operations.monitoring}
        canSchedule={operations.canSchedule}
        name={operations.name}
        onNameChange={operations.setName}
        intervalMinutes={operations.intervalMinutes}
        onIntervalChange={operations.setIntervalMinutes}
        notifyUrl={operations.notifyUrl}
        onNotifyUrlChange={operations.setNotifyUrl}
        onCreate={operations.create}
        creating={operations.creating}
        onToggle={operations.toggle}
        onRemove={operations.remove}
      />

      <RunnersPanel
        jobs={operations.jobs}
        canRegister={operations.canSchedule}
        onRegister={operations.registerRunner}
      />

      <AuditPanel events={operations.audit} approvals={operations.approvals} />
    </section>
  );
}
