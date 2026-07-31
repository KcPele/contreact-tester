"use client";

import { AlertCircle, Play, RotateCcw, Trash2 } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ApiTestRun, TestCaseRunResult } from "@/lib/testing/types";
import type { TestResultFilter } from "@/lib/stores/test-runs-store";
import { AiFailureExplanation } from "@/modules/testing/ai/ai-failure-explanation";
import { TestReportHealing } from "./test-report-healing";
import { AssertionPromoteButton } from "./test-report-promote";
import { TestReportEvidence } from "./test-report-evidence";
import { TestReportShrink } from "./test-report-shrink";
import { TestReportExportMenu } from "./test-report-export-menu";
import { useTestReportResults } from "./test-reports-hooks";
import { TestReportsSummary } from "./test-reports-summary";
import {
  formatDuration,
  formatEvidence,
  formatRunDate,
  resultStatusLabel,
  runStatusLabel,
} from "./test-reports-utils";

const FILTERS: { value: TestResultFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "passed", label: "Passed" },
  { value: "failed", label: "Failed" },
  { value: "error", label: "Errored" },
  { value: "skipped", label: "Skipped" },
];

function ResultBadge({ status }: { status: TestCaseRunResult["status"] }) {
  return (
    <Badge variant={status === "failed" || status === "error" ? "destructive" : "outline"}>
      {resultStatusLabel(status)}
    </Badge>
  );
}

function AssertionValue({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <pre className="mt-1 max-h-40 overflow-auto rounded bg-muted/50 p-2 font-mono text-xs whitespace-pre-wrap break-all">
        {value === undefined ? "—" : formatEvidence(value)}
      </pre>
    </div>
  );
}

function AssertionResults({ result }: { result: TestCaseRunResult }) {
  if (result.assertionResults.length === 0) {
    return <p className="text-sm text-muted-foreground">No assertions were evaluated.</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      {result.assertionResults.map((assertion) => (
        <div key={assertion.assertionId} className="rounded-lg border p-3">
          <div className="flex items-start justify-between gap-2">
            <p className="font-medium">{assertion.label}</p>
            <Badge variant={assertion.passed ? "outline" : "destructive"}>
              {assertion.passed ? "Passed" : "Failed"}
            </Badge>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <AssertionValue label="Expected" value={assertion.expected} />
            <AssertionValue label="Actual" value={assertion.actual} />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 text-sm text-muted-foreground">{assertion.message}</p>
            <AssertionPromoteButton testCaseId={result.testCaseId} assertion={assertion} />
          </div>
        </div>
      ))}
    </div>
  );
}

function TestReportHeader({
  run,
  active,
  onDelete,
  onRerunRun,
}: {
  run: ApiTestRun;
  active: boolean;
  onDelete: () => void;
  onRerunRun?: (run: ApiTestRun) => void;
}) {
  return (
    <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-heading text-lg font-semibold">{run.name}</h3>
          <Badge variant={run.status === "failed" ? "destructive" : "outline"}>
            {active ? <Play className="animate-pulse" /> : null}
            {runStatusLabel(run.status)}
          </Badge>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Started {formatRunDate(run.startedAt)}
          {active ? " · Results update as cases finish." : ""}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <TestReportExportMenu run={run} />
        {onRerunRun ? (
          <Button variant="outline" size="sm" onClick={() => onRerunRun(run)} disabled={active}>
            <RotateCcw data-icon="inline-start" /> Re-run
          </Button>
        ) : null}
        <Button variant="outline" size="sm" className="text-destructive" onClick={onDelete}>
          <Trash2 data-icon="inline-start" /> Delete
        </Button>
      </div>
    </header>
  );
}

function TestResultFilters({
  filter,
  onChange,
}: {
  filter: TestResultFilter;
  onChange: (filter: TestResultFilter) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Filter case results">
      {FILTERS.map(({ value, label }) => (
        <Button
          key={value}
          type="button"
          size="sm"
          variant={filter === value ? "secondary" : "ghost"}
          aria-pressed={filter === value}
          onClick={() => onChange(value)}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}

function TestCaseResults({
  run,
  results,
  filter,
  active,
  onRerunCase,
}: {
  run: ApiTestRun;
  results: TestCaseRunResult[];
  filter: TestResultFilter;
  active: boolean;
  onRerunCase?: (run: ApiTestRun, result: TestCaseRunResult) => void;
}) {
  if (results.length === 0) {
    return (
      <div className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-center">
        <AlertCircle className="size-5 text-muted-foreground" />
        <p className="text-sm font-medium">No {filter === "all" ? "" : `${filter} `}results</p>
        <p className="text-xs text-muted-foreground">
          {active ? "Cases will appear as the run progresses." : "Choose another status filter."}
        </p>
      </div>
    );
  }
  return (
    <Accordion type="multiple" className="rounded-lg border px-3">
      {results.map((result) => (
        <AccordionItem key={result.id} value={result.id}>
          <AccordionTrigger className="gap-3 hover:no-underline">
            <span className="flex min-w-0 flex-1 flex-col gap-1 pr-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="truncate">{result.testCaseName}</span>
              <span className="flex shrink-0 items-center gap-2">
                {result.phase ? <Badge variant="secondary" className="capitalize">{result.phase}</Badge> : null}
                {result.dataRowId ? <Badge variant="outline">Row {result.dataRowId}</Badge> : null}
                <span className="text-xs font-normal text-muted-foreground">
                  {formatDuration(result.durationMs)}
                </span>
                <ResultBadge status={result.status} />
              </span>
            </span>
          </AccordionTrigger>
          <AccordionContent className="flex flex-col gap-4 pt-2">
            {result.error ? (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                {result.error}
              </div>
            ) : null}
            <AssertionResults result={result} />
            <TestReportEvidence result={result} />
            <TestReportShrink backendId={run.backendId} result={result} />
            {onRerunCase && (result.status === "failed" || result.status === "error") ? (
              <Button variant="outline" size="sm" className="self-start" onClick={() => onRerunCase(run, result)}>
                <RotateCcw data-icon="inline-start" /> Re-run case
              </Button>
            ) : null}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

export function TestReportDetail({
  run,
  onDelete,
  onRerunRun,
  onRerunCase,
}: {
  run: ApiTestRun;
  onDelete: () => void;
  onRerunRun?: (run: ApiTestRun) => void;
  onRerunCase?: (run: ApiTestRun, result: TestCaseRunResult) => void;
}) {
  const report = useTestReportResults(run);

  return (
    <article className="flex min-w-0 flex-col gap-4" aria-label={`Report: ${run.name}`}>
      <TestReportHeader run={run} active={report.active} onDelete={onDelete} onRerunRun={onRerunRun} />

      <TestReportsSummary run={run} />
      <AiFailureExplanation run={run} />
      <TestReportHealing run={run} />
      <TestResultFilters filter={report.filter} onChange={report.setFilter} />
      <TestCaseResults
        run={run}
        results={report.visibleResults}
        filter={report.filter}
        active={report.active}
        onRerunCase={onRerunCase}
      />
    </article>
  );
}
