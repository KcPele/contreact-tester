import { Card, CardContent } from "@/components/ui/card";
import type { Automation } from "@/lib/automations/types";

export function AutomationsSummary({ automations }: { automations: readonly Automation[] }) {
  const items = [
    { label: "Active", value: automations.filter((entry) => entry.enabled).length },
    { label: "Failing", value: automations.filter((entry) => entry.lastStatus === "failed" || entry.lastStatus === "error").length },
    { label: "On GitHub push", value: automations.filter((entry) => entry.triggers.github.enabled).length },
    { label: "Scheduled", value: automations.filter((entry) => entry.triggers.schedule.enabled).length },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((item) => (
        <Card key={item.label} className="py-4">
          <CardContent>
            <p className="text-xs text-muted-foreground">{item.label}</p>
            <p className="text-2xl font-semibold tabular-nums">{item.value}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
