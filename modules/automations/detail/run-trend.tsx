import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AutomationRun } from "@/lib/automations/types";
import { cn } from "@/lib/utils";

const METRIC_FOR: Record<string, { key: string; label: string; max?: number }> = {
  score: { key: "score", label: "Score", max: 100 },
  latencyMs: { key: "latencyMs", label: "Latency (ms)" },
  daysLeft: { key: "daysLeft", label: "Days until expiry" },
};

/** Bar sparkline of the primary metric over recent runs. */
export function RunTrend({ runs }: { runs: readonly AutomationRun[] }) {
  const ordered = [...runs].reverse().slice(-30);
  const metric = Object.values(METRIC_FOR).find((entry) => ordered.some((run) => typeof run.metrics[entry.key] === "number"));
  if (!metric || ordered.length < 2) return null;
  const values = ordered.map((run) => (typeof run.metrics[metric.key] === "number" ? (run.metrics[metric.key] as number) : 0));
  const max = metric.max ?? Math.max(...values, 1);
  return (
    <Card>
      <CardHeader><CardTitle>{metric.label} over the last {ordered.length} runs</CardTitle></CardHeader>
      <CardContent>
        <div className="flex h-24 items-end gap-1" role="img" aria-label={`${metric.label} trend`}>
          {ordered.map((run, index) => (
            <span
              key={run.id}
              title={`${values[index]} · ${new Date(run.startedAt).toLocaleString()}`}
              className={cn("flex-1 rounded-t-sm transition-all duration-500", run.status === "passed" ? "bg-success/70" : run.status === "failed" ? "bg-destructive/70" : "bg-warning/70")}
              style={{ height: `${Math.max(4, (values[index]! / max) * 100)}%` }}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
