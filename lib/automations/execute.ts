import { runBackendScan } from "@/lib/audit/backend-scan";
import { runFrontendAudit } from "@/lib/audit/frontend/frontend-audit";
import { severityRank } from "@/lib/audit/scoring";
import type { AuditReport, AuditSeverity, Prober } from "@/lib/audit/types";
import { runSpecAudit } from "@/lib/audit/spec/spec-audit";
import { parseAnySpecText } from "@/lib/swagger/parse-any-spec";
import type { Automation, AutomationStatus } from "./types";

export type ExecutionDependencies = {
  /** Audits a lockfile's text against a vulnerability database. */
  auditDependencies?: (text: string, name: string) => Promise<AuditReport>;
  prober: Prober;
  /** Returns days until expiry, or throws. */
  certificateDaysLeft: (host: string, port: number) => Promise<{ daysLeft: number; issuer: string; validTo: string }>;
  /** Runs a stored suite; absent when the server has no project for the backend. */
  runSuite?: (input: { backendId: string; suiteId?: string }) => Promise<{ passed: number; failed: number; total: number } | { error: string }>;
};

export type ExecutionResult = {
  status: AutomationStatus;
  summary: string;
  metrics: Record<string, number | string>;
  report?: AuditReport;
  /** Replaces `automation.state` when present. */
  nextState?: Record<string, unknown>;
};

function gate(report: AuditReport, failOn: AuditSeverity, minScore: number): ExecutionResult {
  const blocking = report.findings.filter((finding) => severityRank(finding.severity) <= severityRank(failOn));
  const nothingRan = report.checks.length > 0 && report.checks.every((check) => check.status === "skipped");
  const failed = blocking.length > 0 || report.score < minScore;
  const parts = [`Grade ${report.grade} (${report.score}/100)`, `${report.findings.length} finding(s)`];
  if (blocking.length) parts.push(`${blocking.length} at or above ${failOn}`);
  if (report.facts.unreachable) parts.push(`unreachable: ${report.facts.unreachable}`);
  return {
    status: nothingRan ? "error" : failed ? "failed" : "passed",
    summary: nothingRan ? `Target unreachable: ${report.facts.unreachable ?? "no response"}` : parts.join(" · "),
    metrics: { score: report.score, grade: report.grade, findings: report.findings.length, critical: report.counts.critical, high: report.counts.high },
    report,
  };
}

export async function executeAutomation(automation: Automation, dependencies: ExecutionDependencies): Promise<ExecutionResult> {
  const config = automation.config;
  try {
    switch (config.type) {
      case "security-scan": {
        const report = await runBackendScan({
          name: automation.name,
          subject: config.subject,
          targets: config.targets,
          ...(config.checkIds ? { checkIds: config.checkIds } : {}),
          prober: dependencies.prober,
        });
        return gate(report, config.failOn, config.minScore);
      }
      case "frontend-audit": {
        const report = await runFrontendAudit({ url: config.url, prober: dependencies.prober });
        return gate(report, config.failOn, config.minScore);
      }
      case "spec-audit": {
        const document = await dependencies.prober({ method: "GET", url: config.url, followRedirects: true, headers: { accept: "application/json, text/plain" } });
        if (document.error || document.status >= 400) return { status: "error", summary: `Could not fetch the spec: ${document.error ?? `HTTP ${document.status}`}`, metrics: {} };
        const report = runSpecAudit(parseAnySpecText(document.body).spec, { subject: config.url });
        return gate({ ...report, name: automation.name }, config.failOn, config.minScore);
      }
      case "dependency-audit": {
        if (!dependencies.auditDependencies) return { status: "error", summary: "Dependency audits are not available on this server.", metrics: {} };
        const lockfile = await dependencies.prober({ method: "GET", url: config.url, followRedirects: true });
        if (lockfile.error || lockfile.status >= 400) return { status: "error", summary: `Could not fetch the lockfile: ${lockfile.error ?? `HTTP ${lockfile.status}`}`, metrics: {} };
        const report = await dependencies.auditDependencies(lockfile.body, automation.name);
        return gate({ ...report, subject: config.url }, config.failOn, config.minScore);
      }
      case "uptime": {
        const response = await dependencies.prober({ method: config.method, url: config.url, followRedirects: true });
        const problems: string[] = [];
        if (response.error) problems.push(response.error);
        else {
          if (response.status !== config.expectStatus) problems.push(`status ${response.status}, expected ${config.expectStatus}`);
          if (response.durationMs > config.maxLatencyMs) problems.push(`${response.durationMs} ms > ${config.maxLatencyMs} ms budget`);
          if (config.contains && !response.body.includes(config.contains)) problems.push(`body missing "${config.contains}"`);
        }
        return {
          status: problems.length ? "failed" : "passed",
          summary: problems.length ? problems.join("; ") : `Up · ${response.status} in ${response.durationMs} ms`,
          metrics: { status: response.status, latencyMs: response.durationMs },
        };
      }
      case "ssl-expiry": {
        const certificate = await dependencies.certificateDaysLeft(config.host, config.port);
        const expiring = certificate.daysLeft <= config.warnDays;
        return {
          status: certificate.daysLeft <= 0 || expiring ? "failed" : "passed",
          summary: certificate.daysLeft <= 0
            ? `Certificate expired ${certificate.validTo}`
            : `${certificate.daysLeft} day(s) left (expires ${certificate.validTo})${expiring ? ` — inside the ${config.warnDays}-day warning window` : ""}`,
          metrics: { daysLeft: certificate.daysLeft, issuer: certificate.issuer },
        };
      }
      case "header-watch": {
        const response = await dependencies.prober({ method: "GET", url: config.url, followRedirects: true });
        if (response.error) return { status: "error", summary: response.error, metrics: {} };
        const current = Object.fromEntries(config.headers.map((name) => [name.toLowerCase(), response.headers[name.toLowerCase()] ?? "(absent)"]));
        const baseline = automation.state.headers as Record<string, string> | undefined;
        if (!baseline) {
          return { status: "passed", summary: `Baseline recorded for ${config.headers.length} header(s)`, metrics: { tracked: config.headers.length }, nextState: { headers: current } };
        }
        const changed = Object.keys(current).filter((name) => baseline[name] !== current[name]);
        return {
          status: changed.length ? "failed" : "passed",
          summary: changed.length
            ? `Changed: ${changed.map((name) => `${name} "${baseline[name] ?? "(new)"}" → "${current[name]}"`).join("; ")}`
            : "No header drift",
          metrics: { tracked: config.headers.length, changed: changed.length },
          // Keep the old baseline on drift so it keeps alerting until someone re-baselines.
          ...(changed.length ? {} : { nextState: { headers: current } }),
        };
      }
      case "test-suite": {
        if (!dependencies.runSuite) return { status: "error", summary: "Suite runs are not available on this server.", metrics: {} };
        const result = await dependencies.runSuite({ backendId: config.backendId, ...(config.suiteId ? { suiteId: config.suiteId } : {}) });
        if ("error" in result) return { status: "error", summary: result.error, metrics: {} };
        return {
          status: result.failed > 0 ? "failed" : "passed",
          summary: `${result.passed}/${result.total} passed`,
          metrics: { passed: result.passed, failed: result.failed, total: result.total },
        };
      }
    }
  } catch (error) {
    return { status: "error", summary: error instanceof Error ? error.message : "Automation failed", metrics: {} };
  }
}

/** Whether to notify, given the previous status. */
export function shouldNotifyAutomation(on: "always" | "on-failure" | "on-change", previous: AutomationStatus | undefined, next: AutomationStatus): boolean {
  if (on === "always") return true;
  if (on === "on-change") return previous !== undefined && previous !== next;
  return next !== "passed";
}

export function isDue(automation: Pick<Automation, "enabled" | "triggers" | "lastRunAt">, now: Date): boolean {
  if (!automation.enabled || !automation.triggers.schedule.enabled) return false;
  if (!automation.lastRunAt) return true;
  return now.getTime() - Date.parse(automation.lastRunAt) >= automation.triggers.schedule.intervalMinutes * 60_000;
}
