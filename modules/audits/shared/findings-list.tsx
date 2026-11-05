"use client";

import { ShieldCheck } from "lucide-react";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { AuditFinding } from "@/lib/audit/types";
import { useFindingsFilter } from "../hooks/use-findings-filter";
import { FindingCard } from "./finding-card";
import { FindingFilters } from "./finding-filters";

export function FindingsList({ findings, newIds }: { findings: readonly AuditFinding[]; newIds?: ReadonlySet<string> }) {
  const filter = useFindingsFilter(findings);

  if (findings.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon"><ShieldCheck /></EmptyMedia>
          <EmptyTitle>No findings</EmptyTitle>
          <EmptyDescription>Every selected check passed for every reachable target.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <FindingFilters
        query={filter.query}
        onQuery={filter.setQuery}
        severities={filter.severities}
        onToggleSeverity={filter.toggleSeverity}
        status={filter.status}
        onStatus={filter.setStatus}
      />
      <p className="text-xs text-muted-foreground">
        Showing {filter.visible.length} of {findings.length}
      </p>
      <div className="grid grid-cols-1 items-start gap-2 lg:grid-cols-2">
        {filter.visible.map((finding) => (
          <FindingCard key={finding.id} finding={finding} isNew={newIds?.has(finding.id)} />
        ))}
      </div>
    </div>
  );
}
