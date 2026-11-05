import { Badge } from "@/components/ui/badge";
import type { AuditSeverity } from "@/lib/audit/types";
import { cn } from "@/lib/utils";
import { SEVERITY_BADGE } from "../utils/severity-styles";

export function SeverityBadge({ severity, className }: { severity: AuditSeverity; className?: string }) {
  return (
    <Badge variant="outline" className={cn("uppercase tracking-wide", SEVERITY_BADGE[severity], className)}>
      {severity}
    </Badge>
  );
}
