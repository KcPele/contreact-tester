import type { ApiTestRun, TestCaseRunResult } from "@/lib/testing/types";
import type { CliEnvironment } from "./runtime-config";

/**
 * GitHub Actions workflow commands.
 *
 * Emitting these puts the exact assertion mismatch inline on the pull request
 * instead of requiring a reviewer to open the job log. Only emitted when the
 * runner sets `GITHUB_ACTIONS`, so local output stays clean.
 */

function escapeData(value: string): string {
  return value.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

function escapeProperty(value: string): string {
  return escapeData(value).replaceAll(":", "%3A").replaceAll(",", "%2C");
}

function annotationsFor(result: TestCaseRunResult, file: string): string[] {
  const lines: string[] = [];
  const title = escapeProperty(result.testCaseName);
  for (const assertion of result.assertionResults) {
    if (assertion.passed) continue;
    lines.push(
      `::error file=${escapeProperty(file)},title=${title}::${escapeData(assertion.message)}`
    );
  }
  if (result.status === "error" && result.error) {
    lines.push(`::error file=${escapeProperty(file)},title=${title}::${escapeData(result.error)}`);
  }
  return lines;
}

export function isGithubActions(environment: CliEnvironment): boolean {
  return environment.GITHUB_ACTIONS === "true";
}

export function githubAnnotations(run: ApiTestRun, manifestPath: string): string[] {
  const lines: string[] = [];
  for (const result of run.results) {
    if (result.status !== "failed" && result.status !== "error") continue;
    lines.push(...annotationsFor(result, manifestPath));
  }
  return lines;
}

/** One-line job summary GitHub shows on the run page. */
export function githubSummary(run: ApiTestRun): string {
  return `${run.passed}/${run.total} passed · ${run.failed} failed · ${run.errors} errored · ${run.skipped} skipped`;
}
