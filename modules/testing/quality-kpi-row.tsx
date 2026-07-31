"use client";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Kpi } from "@/lib/testing/quality-kpis";

/**
 * The headline row. An unavailable measurement is rendered muted with an em
 * dash rather than a zero, because "not measured" and "measured zero" mean
 * opposite things to whoever reads this.
 */

const TONE_CLASS: Record<Kpi["tone"], string> = {
  neutral: "text-foreground",
  good: "text-foreground",
  warn: "text-foreground",
  bad: "text-destructive",
};

const DOT_CLASS: Record<Kpi["tone"], string> = {
  neutral: "bg-muted-foreground/40",
  good: "bg-series-secondary",
  warn: "bg-series-primary",
  bad: "bg-destructive",
};

export function QualityKpiRow({ kpis }: { kpis: Kpi[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {kpis.map((kpi) => (
        <Card key={kpi.id}>
          <CardContent className="flex flex-col gap-1 p-4">
            <div className="flex items-center gap-2">
              {/* Tone is never colour-alone: the value and detail state it too. */}
              <span aria-hidden className={cn("size-1.5 rounded-full", DOT_CLASS[kpi.tone])} />
              <p className="text-xs text-muted-foreground">{kpi.label}</p>
            </div>
            <p
              className={cn(
                "font-heading text-2xl font-semibold tabular-nums",
                kpi.available ? TONE_CLASS[kpi.tone] : "text-muted-foreground"
              )}
            >
              {kpi.value}
            </p>
            <p className="text-xs text-muted-foreground">{kpi.detail}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
