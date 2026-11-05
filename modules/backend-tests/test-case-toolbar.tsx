"use client";

import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { EndpointFilterBar } from "@/modules/backend-panel/endpoint-filter-bar";
import type { EndpointMethodFilter } from "@/modules/backend-panel/hooks/use-endpoint-filter";
import { COVERAGE_FILTERS, type CoverageFilter } from "./test-case-coverage";

type Props = {
  query: string;
  onQuery: (value: string) => void;
  method: EndpointMethodFilter;
  onMethod: (value: EndpointMethodFilter) => void;
  coverage: CoverageFilter;
  onCoverage: (value: CoverageFilter) => void;
  shown: number;
  total: number;
  covered: number;
  cases: number;
};

/** Coverage summary plus search, method and coverage filters for the test list. */
export function TestCaseToolbar(props: Props) {
  const percent = props.total === 0 ? 0 : Math.round((props.covered / props.total) * 100);

  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm">
          <span className="font-medium tabular-nums">{props.covered}</span>
          <span className="text-muted-foreground"> of </span>
          <span className="font-medium tabular-nums">{props.total}</span>
          <span className="text-muted-foreground"> endpoints have tests · </span>
          <span className="font-medium tabular-nums">{props.cases}</span>
          <span className="text-muted-foreground"> cases</span>
        </p>
        <div className="flex items-center gap-1" role="group" aria-label="Filter by test coverage">
          {COVERAGE_FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={props.coverage === option.value}
              onClick={() => props.onCoverage(option.value)}
              className={cn(
                "rounded-md border px-2 py-1 text-xs transition-colors",
                props.coverage === option.value
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <Progress value={percent} aria-label={`${percent}% of endpoints have tests`} />
      <EndpointFilterBar
        query={props.query}
        onQuery={props.onQuery}
        method={props.method}
        onMethod={props.onMethod}
        shown={props.shown}
        total={props.total}
      />
    </div>
  );
}
