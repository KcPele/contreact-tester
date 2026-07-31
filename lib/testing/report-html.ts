import type { ApiTestRun, TestCaseRunResult } from "./types";

/**
 * The shareable report artifact.
 *
 * Self-contained by requirement: no script, no font, no stylesheet fetched from
 * anywhere. Someone opens this from an email attachment on a machine with no
 * network and it has to render completely, so everything is inlined and the
 * interactive parts use `<details>` rather than JavaScript.
 */

function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function pretty(value: unknown): string {
  if (value === undefined) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

/** Expected-vs-actual, side by side, rather than buried in a message string. */
function assertionRow(assertion: TestCaseRunResult["assertionResults"][number]): string {
  const state = assertion.passed ? "pass" : "fail";
  const diff = assertion.passed
    ? ""
    : `<div class="diff">
         <div><span class="k">expected</span><pre>${escapeHtml(pretty(assertion.expected))}</pre></div>
         <div><span class="k">actual</span><pre>${escapeHtml(pretty(assertion.actual))}</pre></div>
       </div>`;
  return `<li class="${state}">
    <span class="pill ${state}">${assertion.passed ? "pass" : "fail"}</span>
    <strong>${escapeHtml(assertion.label)}</strong>
    <p class="msg">${escapeHtml(assertion.message)}</p>
    ${diff}
  </li>`;
}

function evidenceBlock(title: string, value: unknown): string {
  const text = pretty(value);
  if (!text) return "";
  return `<h4>${escapeHtml(title)}</h4><pre>${escapeHtml(text)}</pre>`;
}

function caseSection(result: TestCaseRunResult): string {
  const failing = result.status === "failed" || result.status === "error";
  return `<details class="case" ${failing ? "open" : ""}>
    <summary>
      <span class="pill ${escapeHtml(result.status)}">${escapeHtml(result.status)}</span>
      <span class="name">${escapeHtml(result.testCaseName)}</span>
      <span class="meta">${escapeHtml(result.durationMs)} ms${
        result.attemptCount && result.attemptCount > 1
          ? ` · ${result.attemptCount} attempts`
          : ""
      }</span>
    </summary>
    ${result.error ? `<p class="error">${escapeHtml(result.error)}</p>` : ""}
    <ul class="assertions">${result.assertionResults.map(assertionRow).join("")}</ul>
    ${evidenceBlock("Request", result.request)}
    ${evidenceBlock("Response", result.response)}
    ${result.contract ? evidenceBlock("Contract call", result.contract) : ""}
  </details>`;
}

/**
 * Provenance a reader needs to trust or reproduce the run: when, what triggered
 * it, which environment and data row, and how long it took.
 */
function provenance(run: ApiTestRun): string {
  const rows: Array<[string, string | undefined]> = [
    ["Started", run.startedAt],
    ["Completed", run.completedAt],
    ["Trigger", run.trigger],
    ["Backend", run.backendId],
    ["Suite", run.suiteId],
    ["Workflow", run.workflowId],
    ["Environment", run.environmentId],
    ["Data table", run.dataTableId],
  ];
  return rows
    .filter(([, value]) => Boolean(value))
    .map(([key, value]) => `<div><dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd></div>`)
    .join("");
}

const STYLE = `
:root{--ink:#211d18;--muted:#6f685f;--surface:#faf7ee;--card:#fff;--line:#e2dccf;
--pass:#1f6f3f;--fail:#b42318;--skip:#8a6d1f;--accent:#bb7412}
*{box-sizing:border-box}
body{font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;margin:0;padding:32px 20px;
background:var(--surface);color:var(--ink);line-height:1.5}
.wrap{max-width:1040px;margin:0 auto}
h1{font-size:1.6rem;margin:0 0 4px}
h4{margin:14px 0 4px;font-size:.78rem;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
header,section,.case{background:var(--card);border:1px solid var(--line);border-radius:12px;
padding:18px;margin-bottom:14px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:12px;padding:0;border:0;background:none}
.tile{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin:0}
.tile span{display:block;font-size:.75rem;color:var(--muted)}
.tile strong{display:block;font-size:1.6rem;font-variant-numeric:tabular-nums}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin:0}
dt{font-size:.72rem;color:var(--muted)}
dd{margin:0;font-size:.85rem;word-break:break-word}
summary{cursor:pointer;display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-weight:600}
.name{flex:1;min-width:0}
.meta{font-size:.78rem;color:var(--muted);font-weight:400}
.pill{font-size:.7rem;text-transform:uppercase;letter-spacing:.04em;padding:2px 8px;
border-radius:999px;border:1px solid var(--line);font-weight:700}
.pill.passed,.pill.pass{color:var(--pass)}
.pill.failed,.pill.error,.pill.fail{color:var(--fail)}
.pill.skipped{color:var(--skip)}
ul.assertions{list-style:none;padding:0;margin:12px 0 0}
ul.assertions li{border-top:1px solid var(--line);padding:10px 0}
.msg{margin:4px 0 0;font-size:.85rem;color:var(--muted)}
.diff{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px}
@media(max-width:640px){.diff{grid-template-columns:1fr}}
.k{font-size:.7rem;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
pre{white-space:pre-wrap;word-break:break-word;max-height:340px;overflow:auto;
background:var(--surface);border:1px solid var(--line);padding:10px;border-radius:8px;
font-size:.78rem;margin:4px 0 0}
.error{color:var(--fail);font-weight:600}
footer{color:var(--muted);font-size:.78rem;text-align:center;padding:8px 0 0}
`;

export function serializeHtmlReport(run: ApiTestRun): string {
  const failing = run.failed + run.errors;
  const verdict = run.status === "passed"
    ? "All assertions passed"
    : `${failing} case${failing === 1 ? "" : "s"} failed or errored`;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(run.name)} — test report</title>
<style>${STYLE}</style></head>
<body><div class="wrap">
<header>
  <h1>${escapeHtml(run.name)}</h1>
  <p><span class="pill ${escapeHtml(run.status)}">${escapeHtml(run.status)}</span> ${escapeHtml(verdict)}</p>
</header>

<section class="tiles" aria-label="Run summary">
  <div class="tile"><span>Total</span><strong>${run.total}</strong></div>
  <div class="tile"><span>Passed</span><strong>${run.passed}</strong></div>
  <div class="tile"><span>Failed</span><strong>${run.failed}</strong></div>
  <div class="tile"><span>Errors</span><strong>${run.errors}</strong></div>
  <div class="tile"><span>Skipped</span><strong>${run.skipped}</strong></div>
  <div class="tile"><span>Duration</span><strong>${escapeHtml(run.durationMs ?? 0)}<small> ms</small></strong></div>
</section>

<section aria-label="Provenance"><dl>${provenance(run)}</dl></section>

<main>${run.results.map(caseSection).join("\n")}</main>

<footer>Generated by Contract Tester · run ${escapeHtml(run.id)}</footer>
</div></body></html>`;
}
