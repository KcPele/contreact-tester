"use client";

import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AUDIT_SEVERITIES, type AuditSeverity } from "@/lib/audit/types";
import { cn } from "@/lib/utils";
import type { TriageFilter } from "../hooks/use-findings-filter";
import { SEVERITY_BADGE } from "../utils/severity-styles";

type Props = {
  query: string;
  onQuery: (value: string) => void;
  severities: AuditSeverity[];
  onToggleSeverity: (level: AuditSeverity) => void;
  status: TriageFilter;
  onStatus: (value: TriageFilter) => void;
};

export function FindingFilters({ query, onQuery, severities, onToggleSeverity, status, onStatus }: Props) {
  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
      <div className="relative flex-1">
        <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Search title, endpoint, OWASP, CWE…" className="pl-8" aria-label="Search findings" />
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by severity">
        {AUDIT_SEVERITIES.map((level) => {
          const active = severities.includes(level);
          return (
            <button
              key={level}
              type="button"
              aria-pressed={active}
              onClick={() => onToggleSeverity(level)}
              className={cn(
                "rounded-md border px-2 py-1 text-xs font-medium uppercase transition-colors",
                active ? SEVERITY_BADGE[level] : "text-muted-foreground hover:bg-muted"
              )}
            >
              {level}
            </button>
          );
        })}
      </div>
      <Select value={status} onValueChange={(value) => onStatus(value as TriageFilter)}>
        <SelectTrigger className="w-full lg:w-44" aria-label="Filter by triage status">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All statuses</SelectItem>
          <SelectItem value="open">Open</SelectItem>
          <SelectItem value="accepted-risk">Accepted risk</SelectItem>
          <SelectItem value="false-positive">False positive</SelectItem>
          <SelectItem value="fixed">Fixed</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
