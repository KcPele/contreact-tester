import { CheckCircle2, CircleSlash, TriangleAlert, XCircle } from "lucide-react";
import type { CheckSummary } from "@/lib/audit/types";

const ICONS = {
  passed: <CheckCircle2 className="size-4 text-success" />,
  failed: <XCircle className="size-4 text-destructive" />,
  skipped: <CircleSlash className="size-4 text-muted-foreground" />,
  error: <TriangleAlert className="size-4 text-warning" />,
} as const;

export function ChecksTable({ checks }: { checks: readonly CheckSummary[] }) {
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {checks.map((check) => (
        <li key={check.checkId} className="flex items-center gap-3 px-3 py-2 text-sm">
          {ICONS[check.status]}
          <span className="flex-1">{check.label}</span>
          {check.note ? <span className="hidden text-xs text-muted-foreground sm:inline">{check.note}</span> : null}
          <span className="tabular-nums text-muted-foreground">{check.findings}</span>
        </li>
      ))}
    </ul>
  );
}
