import { createReportArtifact } from "@/lib/testing/report-export";
import type { ApiTestRun, TestCaseRunResult } from "@/lib/testing/types";
import type { Reporter } from "./args";
import { serializeSarif } from "./sarif";

export type ReporterFile = {
  fileName: string;
  content: string;
};

const STATUS_MARK: Record<TestCaseRunResult["status"], string> = {
  passed: "PASS",
  failed: "FAIL",
  error: "ERR ",
  skipped: "SKIP",
};

function failureDetail(result: TestCaseRunResult): string[] {
  const lines: string[] = [];
  for (const assertion of result.assertionResults) {
    if (assertion.passed) continue;
    lines.push(`      ${assertion.label}`);
    if (assertion.message) lines.push(`        ${assertion.message}`);
  }
  if (result.error) lines.push(`      ${result.error}`);
  return lines;
}

/** Human-readable summary for a terminal or a CI log. */
export function formatCliReport(run: ApiTestRun): string {
  const lines: string[] = [run.name, ""];
  for (const result of run.results) {
    lines.push(`  ${STATUS_MARK[result.status]}  ${result.testCaseName}`);
    if (result.status === "failed" || result.status === "error") {
      lines.push(...failureDetail(result));
    }
  }
  lines.push(
    "",
    `  ${run.passed}/${run.total} passed · ${run.failed} failed · ${run.errors} errored · ${run.skipped} skipped`,
    `  duration ${run.durationMs ?? 0}ms`
  );
  return lines.join("\n");
}

export function reporterFiles(
  run: ApiTestRun,
  reporters: readonly Reporter[],
  manifestPath = "project.json"
): ReporterFile[] {
  const files: ReporterFile[] = [];
  for (const reporter of reporters) {
    if (reporter === "cli") continue;
    if (reporter === "sarif") {
      files.push({
        fileName: "contract-tester.sarif",
        content: serializeSarif(run, manifestPath),
      });
      continue;
    }
    const artifact = createReportArtifact(run, reporter);
    files.push({ fileName: artifact.filename, content: artifact.content });
  }
  return files;
}

/** 0 when everything passed, 1 when any case failed or errored. */
export function exitCodeFor(run: ApiTestRun): 0 | 1 {
  return run.failed > 0 || run.errors > 0 ? 1 : 0;
}
