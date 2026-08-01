"use client";

import { ScrollText, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AuditRecord } from "@/lib/auth/audit";
import type { ProductionApproval } from "@/lib/testing/environment-policy";

/**
 * Who was allowed to do what, and who was not.
 *
 * Refusals are shown alongside successes and marked, because they are the more
 * useful half: a repeated denial is either a permission somebody needs or
 * somebody probing, and neither is visible in a log of successes.
 */
export function AuditPanel({
  events,
  approvals,
}: {
  events: readonly AuditRecord[];
  approvals: readonly ProductionApproval[];
}) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ScrollText className="size-4" /> Audit
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {approvals.length > 0 ? (
          <div className="flex flex-col gap-2 rounded-lg border p-3">
            <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="size-3.5" /> Live production approvals
            </span>
            <ul className="flex flex-col gap-1">
              {approvals.map((approval) => (
                <li key={approval.id} className="text-xs">
                  <span className="font-mono">{approval.baseUrl}</span> — approved by{" "}
                  {approval.approvedBy}, expires {approval.expiresAt.slice(11, 16)} UTC
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No audited action yet. Scheduling a run, approving a production target, or being
            refused one all appear here.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {events.slice(0, 50).map((event) => (
              <li
                key={event.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
              >
                <span className="min-w-0 truncate">
                  <Badge
                    variant={event.outcome === "denied" ? "destructive" : "outline"}
                    className="mr-2"
                  >
                    {event.outcome}
                  </Badge>
                  <span className="font-mono">
                    {event.action} {event.subject}
                  </span>
                  {event.reason ? (
                    <span className="text-muted-foreground"> — {event.reason}</span>
                  ) : null}
                </span>
                <span className="text-muted-foreground">
                  {event.actorEmail} · {new Date(event.at).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
