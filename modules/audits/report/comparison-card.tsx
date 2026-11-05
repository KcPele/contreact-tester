import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ReportComparison } from "@/lib/audit/compare";
import { cn } from "@/lib/utils";

export function ComparisonCard({ comparison, previousAt }: { comparison: ReportComparison; previousAt: string }) {
  const Trend = comparison.scoreDelta > 0 ? ArrowUpRight : comparison.scoreDelta < 0 ? ArrowDownRight : Minus;
  const items = [
    { label: "New", value: comparison.introduced.length, tone: "text-destructive" },
    { label: "Resolved", value: comparison.resolved.length, tone: "text-success" },
    { label: "Still open", value: comparison.persisting.length, tone: "text-muted-foreground" },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Since last scan</CardTitle>
        <CardDescription>Compared with {new Date(previousAt).toLocaleString()}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-6">
        <div className={cn("flex items-center gap-1 text-2xl font-semibold tabular-nums", comparison.scoreDelta > 0 ? "text-success" : comparison.scoreDelta < 0 ? "text-destructive" : "text-muted-foreground")}>
          <Trend className="size-5" /> {comparison.scoreDelta > 0 ? "+" : ""}{comparison.scoreDelta}
        </div>
        {items.map((item) => (
          <div key={item.label}>
            <p className="text-xs text-muted-foreground">{item.label}</p>
            <p className={cn("text-xl font-semibold tabular-nums", item.tone)}>{item.value}</p>
          </div>
        ))}
        {comparison.resolved.length ? (
          <ul className="w-full list-disc pl-5 text-xs text-muted-foreground">
            {comparison.resolved.slice(0, 5).map((finding) => <li key={finding.id}>Resolved: {finding.title} — {finding.target}</li>)}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
