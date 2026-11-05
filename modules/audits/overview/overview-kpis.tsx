import { Activity, Gauge, ShieldAlert, Target } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

type Kpi = { label: string; value: string; icon: typeof Gauge; hint: string };

export function OverviewKpis({ averageScore, subjects, openCritical, total }: { averageScore: number | null; subjects: number; openCritical: number; total: number }) {
  const kpis: Kpi[] = [
    { label: "Average score", value: averageScore === null ? "—" : String(averageScore), icon: Gauge, hint: "latest scan per target" },
    { label: "Audited targets", value: String(subjects), icon: Target, hint: "backends and sites" },
    { label: "Open critical + high", value: String(openCritical), icon: ShieldAlert, hint: "not triaged" },
    { label: "Reports", value: String(total), icon: Activity, hint: "kept in this browser" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {kpis.map(({ label, value, icon: Icon, hint }) => (
        <Card key={label} className="py-4">
          <CardContent className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
              <p className="text-[11px] text-muted-foreground">{hint}</p>
            </div>
            <Icon className="size-4 text-brass" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
