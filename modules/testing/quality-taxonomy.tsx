"use client";

import { Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  COVERAGE_DIMENSION_HINTS,
  COVERAGE_DIMENSION_LABELS,
  type CoverageTaxonomyReport,
} from "@/lib/testing/coverage-taxonomy";
import { DimensionBarChart } from "./charts/dimension-bar-chart";

/**
 * Two-tier coverage.
 *
 * The endpoint gap list is the point of the panel: it turns a percentage into
 * named work — this endpoint is exercised, but nothing checks its auth.
 */
export function QualityTaxonomy({ report }: { report: CoverageTaxonomyReport }) {
  const gaps = report.endpoints
    .filter((endpoint) => endpoint.functional && endpoint.gaps.length > 0)
    .slice(0, 8);

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Layers className="size-4" /> Coverage by dimension
        </CardTitle>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-4">
        <DimensionBarChart
          bars={report.dimensions.map((entry) => ({
            id: entry.dimension,
            label: COVERAGE_DIMENSION_LABELS[entry.dimension],
            basisPoints: entry.basisPoints,
            detail: `${entry.covered}/${entry.total}`,
            hint: COVERAGE_DIMENSION_HINTS[entry.dimension],
          }))}
        />

        {gaps.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium">Exercised endpoints with gaps</p>
            <ul className="flex max-h-56 flex-col gap-1.5 overflow-y-auto pr-1">
              {gaps.map((endpoint) => (
                <li key={endpoint.endpointId} className="rounded-lg border p-2">
                  <p className="truncate text-xs font-medium">{endpoint.name}</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {endpoint.gaps.map((dimension) => (
                      <Badge key={dimension} variant="outline" className="text-[0.65rem]">
                        {COVERAGE_DIMENSION_LABELS[dimension]}
                      </Badge>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
