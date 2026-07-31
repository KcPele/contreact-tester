"use client";

import { TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { RunHistoryTrend } from "@/lib/testing/history-analytics";
import { TrendLineChart } from "./charts/trend-line-chart";

/**
 * Pass rate and latency over the retained run history.
 *
 * Two charts rather than one with two axes: a rate and a duration have
 * different scales, and overlaying them would invent a relationship the data
 * does not have.
 */
export function QualityTrends({ trend }: { trend: RunHistoryTrend }) {
  const labels = trend.points.map((point) =>
    new Date(point.startedAt).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  );

  const passRate = trend.points.map((point) => (point.passRateBasisPoints ?? 0) / 100);
  const p50 = trend.points.map((point) => point.p50DurationMs ?? 0);
  const p95 = trend.points.map((point) => point.p95DurationMs ?? 0);

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="size-4" /> Pass rate
          </CardTitle>
        </CardHeader>
        <CardContent className="min-w-0">
          <TrendLineChart
            series={[{ id: "pass", label: "Pass rate", color: "series-primary", points: passRate }]}
            labels={labels}
            formatValue={(value) => `${value.toFixed(0)}%`}
          />
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="size-4" /> Latency
          </CardTitle>
        </CardHeader>
        <CardContent className="min-w-0">
          <TrendLineChart
            series={[
              { id: "p50", label: "p50", color: "series-primary", points: p50 },
              { id: "p95", label: "p95", color: "series-secondary", points: p95 },
            ]}
            labels={labels}
            formatValue={(value) => `${Math.round(value)}ms`}
          />
        </CardContent>
      </Card>
    </div>
  );
}
