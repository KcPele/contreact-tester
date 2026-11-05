import { budgetedProber } from "../budgeted-prober";
import { cookieFlagsCheck } from "../checks/headers";
import { stableId } from "../finding-id";
import { countBySeverity, gradeFor, scoreFindings, sortFindings } from "../scoring";
import type { AuditFinding, AuditReport, CheckSummary, Prober } from "../types";
import { FRONTEND_CHECKS } from "./checks";
import { detectFramework, scriptRefs } from "./detect";

export const FRONTEND_CHECK_CATALOGUE = [
  ...FRONTEND_CHECKS.map(({ id, label }) => ({ id, label })),
  { id: "cookie-flags", label: "Cookie flags" },
];

/** Audits a deployed web app (Next.js, TanStack Start, Remix, Vite …) from the outside. */
export async function runFrontendAudit(input: {
  url: string;
  prober: Prober;
  maxRequests?: number;
  now?: () => Date;
}): Promise<AuditReport> {
  const now = input.now ?? (() => new Date());
  const started = now();
  const budget = budgetedProber(input.prober, input.maxRequests ?? 40);
  const page = await budget.send({ method: "GET", url: input.url, followRedirects: true, headers: { accept: "text/html" } });
  const facts: Record<string, string> = {};
  const findings = new Map<string, AuditFinding>();
  const checks: CheckSummary[] = [];

  const finish = (): AuditReport => {
    const list = sortFindings([...findings.values()]);
    const counts = countBySeverity(list);
    const score = scoreFindings(list);
    const finished = now();
    return {
      schemaVersion: 1,
      id: `site-${started.getTime().toString(36)}-${stableId(input.url)}`,
      kind: "frontend",
      name: new URL(input.url).host,
      subject: input.url,
      startedAt: started.toISOString(),
      finishedAt: finished.toISOString(),
      durationMs: finished.getTime() - started.getTime(),
      targets: 1,
      requestsSent: budget.count(),
      findings: list,
      checks,
      counts,
      score,
      grade: gradeFor(score, counts),
      facts,
    };
  };

  if (page.error || page.status >= 400) {
    facts.unreachable = page.error ?? `HTTP ${page.status}`;
    for (const check of FRONTEND_CHECKS) checks.push({ checkId: check.id, label: check.label, status: "skipped", findings: 0, note: "Page not reachable." });
    return finish();
  }

  const framework = detectFramework(page);
  facts.status = String(page.status);
  facts.framework = framework ? `${framework.framework}${framework.version ? ` ${framework.version}` : ""}` : "Unknown";
  if (framework) facts.frameworkEvidence = framework.evidence;
  if (page.headers.server) facts.server = page.headers.server;
  if (page.headers["x-vercel-id"]) facts.hosting = "Vercel";
  else if (page.headers["cf-ray"]) facts.hosting = "Cloudflare";
  else if (page.headers["x-nf-request-id"]) facts.hosting = "Netlify";
  const scripts = scriptRefs(page.body, input.url);
  facts.scripts = String(scripts.length);

  const add = (checkId: string, result: { title: string; target?: string } & Omit<AuditFinding, "id" | "checkId" | "target">) => {
    const target = result.target ?? input.url;
    const id = stableId(checkId, target, result.title);
    findings.set(id, { ...result, id, checkId, target });
  };

  for (const check of FRONTEND_CHECKS) {
    try {
      const results = await check.run({ pageUrl: input.url, page, scripts, send: budget.send, framework: framework?.framework ?? null });
      results.forEach((result) => add(check.id, result));
      checks.push({ checkId: check.id, label: check.label, status: results.length ? "failed" : "passed", findings: results.length });
    } catch {
      checks.push({ checkId: check.id, label: check.label, status: "error", findings: 0 });
    }
  }
  const cookies = await cookieFlagsCheck.run({ target: { method: "GET", url: input.url }, baseline: page, send: budget.send, authHeaders: {}, safeMethod: true });
  cookies.forEach((result) => add("cookie-flags", result));
  checks.push({ checkId: "cookie-flags", label: "Cookie flags", status: cookies.length ? "failed" : "passed", findings: cookies.length });

  return finish();
}
