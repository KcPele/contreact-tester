import { owaspCoverage } from "../owasp";
import { AUDIT_SEVERITIES, type AuditReport } from "../types";
import { FALLBACK_PALETTE, type ReportPalette } from "./palette";

const escape = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Standalone, printable HTML report. Colours come from the live theme. */
export function toHtml(report: AuditReport, palette: ReportPalette = FALLBACK_PALETTE): string {
  const vars = Object.entries(palette).map(([key, value]) => `--${key}:${value}`).join(";");
  const tiles = AUDIT_SEVERITIES.map(
    (level) => `<div class="tile"><span class="dot" style="background:var(--${level})"></span><b>${report.counts[level]}</b><small>${level}</small></div>`
  ).join("");
  const findings = report.findings.length
    ? report.findings.map((finding) => `
      <article class="finding" style="border-left-color:var(--${finding.severity})">
        <header><span class="sev" style="background:var(--${finding.severity})">${finding.severity}</span><h3>${escape(finding.title)}</h3></header>
        <p class="meta"><code>${escape(finding.target)}</code>${finding.owasp ? ` · ${escape(finding.owasp)}` : ""}${finding.cwe ? ` · ${escape(finding.cwe)}` : ""} · ${finding.confidence}</p>
        <p>${escape(finding.detail)}</p>
        ${finding.evidence ? `<pre>${escape(finding.evidence)}</pre>` : ""}
        <p class="fix"><b>Fix:</b> ${escape(finding.remediation)}</p>
      </article>`).join("")
    : "<p>No findings.</p>";
  const checks = report.checks.map((check) => `<tr><td>${escape(check.label)}</td><td>${check.status}</td><td>${check.findings}</td></tr>`).join("");
  const coverage = owaspCoverage(report);
  const owasp = coverage.rows.map((row) => `<tr><td>${escape(row.code)} ${escape(row.name)}</td><td>${row.status === "failed" ? `${row.findings} finding(s)` : row.status}</td></tr>`).join("");
  const facts = Object.entries(report.facts).map(([key, value]) => `<li><b>${escape(key)}:</b> ${escape(value)}</li>`).join("");

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Audit — ${escape(report.name)}</title>
<style>
:root{${vars}}
*{box-sizing:border-box}body{font:14px/1.5 system-ui,sans-serif;color:var(--ink);background:var(--surface);margin:0;padding:32px 16px}
main{max-width:920px;margin:auto}h1{margin:0 0 4px;font-size:28px}.muted{color:var(--muted)}
.hero{display:flex;gap:24px;align-items:center;border:1px solid var(--border);border-radius:12px;padding:20px;margin:20px 0}
.grade{font-size:56px;font-weight:700;color:var(--accent);line-height:1}.tiles{display:flex;flex-wrap:wrap;gap:8px}
.tile{border:1px solid var(--border);border-radius:8px;padding:8px 12px;display:flex;gap:6px;align-items:center}.tile small{color:var(--muted)}
.dot{width:8px;height:8px;border-radius:50%}table{width:100%;border-collapse:collapse;margin:8px 0 24px}td,th{border-bottom:1px solid var(--border);padding:6px;text-align:left}
.finding{border:1px solid var(--border);border-left:4px solid;border-radius:8px;padding:12px 16px;margin:12px 0;break-inside:avoid}
.finding header{display:flex;gap:8px;align-items:center}.finding h3{margin:0;font-size:15px}
.sev{color:var(--surface);border-radius:4px;padding:1px 6px;font-size:11px;text-transform:uppercase}
.meta{color:var(--muted);font-size:12px;word-break:break-all}pre{background:var(--border);padding:8px;border-radius:6px;white-space:pre-wrap}
</style></head><body><main>
<h1>Security audit — ${escape(report.name)}</h1>
<p class="muted">${escape(report.subject)} · ${new Date(report.startedAt).toUTCString()} · ${report.targets} target(s) · ${report.requestsSent} request(s)</p>
<section class="hero"><div><div class="grade">${report.grade}</div><div class="muted">${report.score}/100</div></div><div class="tiles">${tiles}</div></section>
${facts ? `<h2>Facts</h2><ul>${facts}</ul>` : ""}
<h2>Checks</h2><table><thead><tr><th>Check</th><th>Status</th><th>Findings</th></tr></thead><tbody>${checks}</tbody></table>
<h2>OWASP coverage</h2><p class="muted">${escape(coverage.standard)}</p><table><tbody>${owasp}</tbody></table>
<h2>Findings</h2>${findings}
</main></body></html>`;
}
