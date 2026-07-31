import { serializeHtmlReport } from "./report-html";
import type {
  ApiTestRun,
  TestCaseRunResult,
} from "./types";

export type ReportExportFormat = "json" | "junit" | "html";

export type ReportArtifact = {
  content: string;
  filename: string;
  mimeType: string;
};

function escapeXml(value: unknown): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function safeFilename(value: string): string {
  const normalized = value
    .normalize("NFKD")
    .replaceAll(/[^a-zA-Z0-9._-]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .toLowerCase();
  return normalized || "api-test-run";
}

function seconds(milliseconds: number | undefined): string {
  return ((milliseconds ?? 0) / 1_000).toFixed(3);
}

function resultMessage(result: TestCaseRunResult): string {
  if (result.error) return result.error;
  const failures = result.assertionResults
    .filter((assertion) => !assertion.passed)
    .map((assertion) => `${assertion.label}: ${assertion.message}`);
  return failures.join("\n") || result.status;
}

function resultEvidence(result: TestCaseRunResult): string {
  return JSON.stringify(
    {
      request: result.request,
      response: result.response,
      assertions: result.assertionResults,
      errorCode: result.errorCode,
    },
    null,
    2
  );
}

function junitCase(run: ApiTestRun, result: TestCaseRunResult): string {
  const attributes = [
    `name="${escapeXml(result.testCaseName)}"`,
    `classname="${escapeXml(run.name)}"`,
    `time="${seconds(result.durationMs)}"`,
  ].join(" ");
  const outcome =
    result.status === "failed"
      ? `<failure message="${escapeXml(resultMessage(result))}">${escapeXml(resultMessage(result))}</failure>`
      : result.status === "error"
        ? `<error message="${escapeXml(resultMessage(result))}" type="${escapeXml(result.errorCode ?? "error")}">${escapeXml(resultMessage(result))}</error>`
        : result.status === "skipped"
          ? `<skipped message="${escapeXml(result.error ?? "Skipped")}"/>`
          : "";
  return `    <testcase ${attributes}>${outcome}<system-out>${escapeXml(resultEvidence(result))}</system-out></testcase>`;
}

export function serializeJunit(run: ApiTestRun): string {
  const attributes = [
    `name="${escapeXml(run.name)}"`,
    `tests="${run.total}"`,
    `failures="${run.failed}"`,
    `errors="${run.errors}"`,
    `skipped="${run.skipped}"`,
    `time="${seconds(run.durationMs)}"`,
    `timestamp="${escapeXml(run.startedAt)}"`,
  ].join(" ");
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites tests="${run.total}" failures="${run.failed}" errors="${run.errors}" skipped="${run.skipped}">`,
    `  <testsuite ${attributes}>`,
    ...run.results.map((result) => junitCase(run, result)),
    "  </testsuite>",
    "</testsuites>",
    "",
  ].join("\n");
}

/** Kept as the public name; the artifact itself lives in report-html.ts. */
export function serializeHtml(run: ApiTestRun): string {
  return serializeHtmlReport(run);
}

export function createReportArtifact(
  run: ApiTestRun,
  format: ReportExportFormat
): ReportArtifact {
  const base = `${safeFilename(run.name)}-${run.id.slice(0, 8)}`;
  if (format === "junit") {
    return {
      content: serializeJunit(run),
      filename: `${base}.xml`,
      mimeType: "application/xml;charset=utf-8",
    };
  }
  if (format === "html") {
    return {
      content: serializeHtml(run),
      filename: `${base}.html`,
      mimeType: "text/html;charset=utf-8",
    };
  }
  return {
    content: `${JSON.stringify(run, null, 2)}\n`,
    filename: `${base}.json`,
    mimeType: "application/json;charset=utf-8",
  };
}
