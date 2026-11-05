"use client";

import { ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AuditFinding } from "@/lib/audit/types";
import { useAuditReportsStore, type FindingTriage } from "@/lib/stores/audit-reports-store";
import { cn } from "@/lib/utils";
import { SEVERITY_BORDER } from "../utils/severity-styles";
import { SeverityBadge } from "./severity-badge";

/** One finding: summary row, expandable detail, triage control. */
export function FindingCard({ finding, isNew }: { finding: AuditFinding; isNew?: boolean }) {
  const triage = useAuditReportsStore((state) => state.triage[finding.id] ?? "open");
  const setTriage = useAuditReportsStore((state) => state.setTriage);

  return (
    <Collapsible className={cn("group rounded-lg border border-l-4 bg-card", SEVERITY_BORDER[finding.severity], triage !== "open" && "opacity-70")}>
      <CollapsibleTrigger className="flex w-full items-start gap-3 p-3 text-left">
        <SeverityBadge severity={finding.severity} className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {finding.title}
            {isNew ? <Badge variant="secondary">new</Badge> : null}
            {triage !== "open" ? <Badge variant="outline">{triage}</Badge> : null}
          </p>
          <p className="truncate font-mono text-xs text-muted-foreground">{finding.target}</p>
        </div>
        <ChevronDown className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-3 border-t px-3 pt-3 pb-3 text-sm">
        <p>{finding.detail}</p>
        {finding.evidence ? <pre className="overflow-x-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap">{finding.evidence}</pre> : null}
        <p>
          <span className="font-medium">Fix: </span>
          {finding.remediation}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {finding.owasp ? <Badge variant="outline">{finding.owasp}</Badge> : null}
          {finding.cwe ? <Badge variant="outline">{finding.cwe}</Badge> : null}
          <Badge variant="outline">confidence: {finding.confidence}</Badge>
          <div className="ml-auto w-full sm:w-44">
            <Select value={triage} onValueChange={(value) => setTriage(finding.id, value as FindingTriage)}>
              <SelectTrigger className="w-full" aria-label="Triage finding">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="accepted-risk">Accept risk</SelectItem>
                <SelectItem value="false-positive">False positive</SelectItem>
                <SelectItem value="fixed">Mark fixed</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
