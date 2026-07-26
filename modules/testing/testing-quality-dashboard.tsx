"use client";

import { Activity, Gauge, ListChecks, Timer } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { QualityCoverage } from "./quality-coverage";
import { QualityFlakyTests } from "./quality-flaky-tests";
import { QualityMetricCard } from "./quality-metric-card";
import { QualityRunComparison } from "./quality-run-comparison";
import { useTestingQuality } from "./use-testing-quality";

function rate(value: number | null) {
  return value === null ? "—" : `${(value / 100).toFixed(1)}%`;
}

function duration(value: number | null) {
  return value === null ? "—" : `${value.toLocaleString()} ms`;
}

export function TestingQualityDashboard({ backendId }: { backendId: string }) {
  const quality = useTestingQuality(backendId);
  if (!quality.hydrated) return <Skeleton className="min-h-[28rem] rounded-xl" />;

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-labelledby="quality-title">
      <div>
        <h2 id="quality-title" className="font-heading text-xl font-semibold">Quality analytics</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Deterministic trends, regressions, coverage, and flaky-test evidence from the latest 20 runs.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <QualityMetricCard icon={ListChecks} label="Runs analyzed" value={String(quality.trend.runCount)} detail={`${quality.trend.evaluatedCaseCount} evaluated cases`} />
        <QualityMetricCard icon={Activity} label="Pass rate" value={rate(quality.trend.passRateBasisPoints)} detail={`${rate(quality.trend.failureRateBasisPoints)} failing`} />
        <QualityMetricCard icon={Timer} label="p50 latency" value={duration(quality.trend.p50DurationMs)} detail={`p95 ${duration(quality.trend.p95DurationMs)}`} />
        <QualityMetricCard icon={Gauge} label="Operation coverage" value={rate(quality.coverage.aggregate.operations.basisPoints)} detail={`${quality.coverage.endpointCount} endpoints`} />
      </div>
      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <QualityRunComparison comparison={quality.comparison} error={quality.comparisonError} />
        <QualityFlakyTests tests={quality.flaky} caseNames={quality.caseNames} />
      </div>
      <QualityCoverage coverage={quality.coverage} />
    </section>
  );
}
