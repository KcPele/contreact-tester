import type { ApiTestRun, TestCaseRunResult } from "@/lib/testing/types";

const DISPLAY_LIMIT = 12_000;

export function formatDuration(durationMs: number | undefined): string {
  if (durationMs === undefined) return "In progress";
  if (durationMs < 1_000) return `${durationMs} ms`;
  if (durationMs < 60_000) return `${(durationMs / 1_000).toFixed(2)} s`;
  const minutes = Math.floor(durationMs / 60_000);
  const seconds = Math.round((durationMs % 60_000) / 1_000);
  return `${minutes}m ${seconds}s`;
}

export function formatRunDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

export function formatEvidence(value: unknown): string {
  let formatted: string;
  if (typeof value === "string") formatted = value;
  else {
    try {
      formatted = JSON.stringify(value, null, 2);
    } catch {
      formatted = String(value);
    }
  }
  if (formatted.length <= DISPLAY_LIMIT) return formatted;
  return `${formatted.slice(0, DISPLAY_LIMIT)}\n… [display truncated]`;
}

export function runStatusLabel(status: ApiTestRun["status"]): string {
  return status === "canceled" ? "Canceled" : `${status[0].toUpperCase()}${status.slice(1)}`;
}

export function resultStatusLabel(status: TestCaseRunResult["status"]): string {
  return status === "error" ? "Errored" : `${status[0].toUpperCase()}${status.slice(1)}`;
}

export function isRunActive(run: ApiTestRun): boolean {
  return run.status === "queued" || run.status === "running";
}
