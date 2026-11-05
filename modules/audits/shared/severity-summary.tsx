import { AUDIT_SEVERITIES, type AuditSeverity } from "@/lib/audit/types";
import { cn } from "@/lib/utils";
import { SEVERITY_FILL } from "../utils/severity-styles";

/** Stacked bar plus per-severity counts. */
export function SeveritySummary({ counts }: { counts: Record<AuditSeverity, number> }) {
  const total = AUDIT_SEVERITIES.reduce((sum, level) => sum + counts[level], 0);
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
        {total > 0 &&
          AUDIT_SEVERITIES.map((level) =>
            counts[level] ? (
              <span key={level} className={cn("h-full transition-all duration-500", SEVERITY_FILL[level])} style={{ width: `${(counts[level] / total) * 100}%` }} />
            ) : null
          )}
      </div>
      <dl className="grid grid-cols-5 gap-2">
        {AUDIT_SEVERITIES.map((level) => (
          <div key={level} className="rounded-lg border bg-card px-2 py-1.5 text-center">
            <dt className="flex items-center justify-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
              <span className={cn("size-1.5 rounded-full", SEVERITY_FILL[level])} />
              <span className="hidden sm:inline">{level}</span>
              <span className="sm:hidden">{level.slice(0, 1)}</span>
            </dt>
            <dd className="text-lg font-semibold tabular-nums">{counts[level]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
