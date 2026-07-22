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

function escapeHtml(value: unknown): string {
  return escapeXml(value);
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

function htmlResult(result: TestCaseRunResult): string {
  const assertions = result.assertionResults
    .map(
      (assertion) =>
        `<li class="${assertion.passed ? "passed" : "failed"}"><strong>${escapeHtml(assertion.label)}</strong> — ${escapeHtml(assertion.message)}</li>`
    )
    .join("");
  return `<details><summary><span class="status ${escapeHtml(result.status)}">${escapeHtml(result.status)}</span> ${escapeHtml(result.testCaseName)} <small>${escapeHtml(result.durationMs)} ms</small></summary>${result.error ? `<p class="error">${escapeHtml(result.error)}</p>` : ""}<ul>${assertions}</ul><h4>Evidence</h4><pre>${escapeHtml(resultEvidence(result))}</pre></details>`;
}

export function serializeHtml(run: ApiTestRun): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(run.name)} — API test report</title>
<style>body{font-family:ui-sans-serif,system-ui;max-width:1100px;margin:0 auto;padding:32px;color:#211d18;background:#faf8f2}header,.summary,details{background:#fff;border:1px solid #ddd7cc;border-radius:12px;padding:18px;margin-bottom:14px}.summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px}.summary div{display:flex;flex-direction:column}.summary strong{font-size:1.5rem}.status{font-weight:700;text-transform:capitalize}.passed{color:#267a46}.failed,.error{color:#b42318}.skipped{color:#806000}summary{cursor:pointer;font-weight:600}small{color:#6f685f}pre{white-space:pre-wrap;word-break:break-word;max-height:420px;overflow:auto;background:#f4f1e9;padding:12px;border-radius:8px}li{margin:6px 0}</style></head>
<body><header><h1>${escapeHtml(run.name)}</h1><p>Status: <strong>${escapeHtml(run.status)}</strong> · Started ${escapeHtml(run.startedAt)} · Trigger ${escapeHtml(run.trigger)}</p></header>
<section class="summary" aria-label="Run summary"><div><span>Total</span><strong>${run.total}</strong></div><div><span>Passed</span><strong>${run.passed}</strong></div><div><span>Failed</span><strong>${run.failed}</strong></div><div><span>Errors</span><strong>${run.errors}</strong></div><div><span>Skipped</span><strong>${run.skipped}</strong></div><div><span>Duration</span><strong>${escapeHtml(run.durationMs ?? 0)} ms</strong></div></section>
<main>${run.results.map(htmlResult).join("\n")}</main></body></html>`;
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
