import "server-only";

import { connect } from "node:tls";
import { and, eq } from "drizzle-orm";
import { runDependencyAudit } from "@/lib/audit/dependencies/dependency-audit";
import { createOsvClient } from "@/lib/audit/dependencies/osv";
import { createNodeProber } from "@/lib/audit/server/node-prober";
import { db } from "@/lib/db";
import { testingProjects } from "@/lib/db/schema";
import { executeControlRun } from "@/lib/testing/control-run";
import { postNotification } from "@/lib/testing/notifications";
import { executeAutomation, isDue, shouldNotifyAutomation, type ExecutionDependencies } from "../execute";
import type { AutomationRun, AutomationTrigger, GithubCommit } from "../types";
import { listAutomations, recordAutomationRun, type StoredAutomation } from "./store";

function certificateDaysLeft(host: string, port: number): ReturnType<ExecutionDependencies["certificateDaysLeft"]> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port, servername: host, timeout: 10_000, rejectUnauthorized: false }, () => {
      const certificate = socket.getPeerCertificate();
      socket.end();
      if (!certificate?.valid_to) return reject(new Error("No certificate presented."));
      const validTo = new Date(certificate.valid_to);
      resolve({
        daysLeft: Math.floor((validTo.getTime() - Date.now()) / 86_400_000),
        issuer: String(certificate.issuer?.O ?? certificate.issuer?.CN ?? "unknown"),
        validTo: validTo.toISOString().slice(0, 10),
      });
    });
    socket.on("timeout", () => {
      socket.destroy();
      reject(new Error("TLS connection timed out."));
    });
    socket.on("error", (error) => reject(new Error(`TLS connection failed: ${error.message}`)));
  });
}

function dependenciesFor(automation: StoredAutomation): ExecutionDependencies {
  return {
    // Large enough for real lockfiles and specs.
    prober: createNodeProber({ maxBodyBytes: 5 * 1024 * 1024, timeoutMs: 20_000 }),
    certificateDaysLeft,
    auditDependencies: (text, name) => runDependencyAudit({ text, name, osv: createOsvClient() }),
    runSuite: async ({ backendId, suiteId }) => {
      const [project] = await db
        .select()
        .from(testingProjects)
        .where(and(eq(testingProjects.teamId, automation.teamId), eq(testingProjects.backendId, backendId)))
        .limit(1);
      if (!project) return { error: "No testing project is stored for this backend — sync it from the Testing workspace first." };
      const result = await executeControlRun(
        { manifest: project.manifest, ...(suiteId ? { suiteId } : {}), stopOnFailure: false, timeoutMs: 30_000 },
        process.env
      );
      if (!result.ok) return { error: result.error };
      return { passed: result.run.passed, failed: result.run.failed + result.run.errors, total: result.run.total };
    },
  };
}

function notificationText(automation: StoredAutomation, run: Omit<AutomationRun, "id" | "automationId">): string {
  const icon = run.status === "passed" ? "✅" : run.status === "failed" ? "❌" : "⚠️";
  const commit = run.commit ? ` · ${run.commit.repository}@${run.commit.branch} ${run.commit.sha.slice(0, 7)}` : "";
  return `${icon} ${automation.name} ${run.status} (${run.trigger}${commit})\n${run.summary}`;
}

/** Executes, records and (when configured) notifies. Never throws. */
export async function runAutomationNow(
  automation: StoredAutomation,
  trigger: AutomationTrigger,
  commit?: GithubCommit
): Promise<AutomationRun> {
  const started = new Date();
  const result = await executeAutomation(automation, dependenciesFor(automation));
  const run = {
    trigger,
    status: result.status,
    summary: result.summary,
    metrics: result.metrics,
    ...(commit ? { commit } : {}),
    ...(result.report ? { report: result.report } : {}),
    startedAt: started.toISOString(),
    durationMs: Date.now() - started.getTime(),
  };
  const recorded = await recordAutomationRun(automation, run, result.nextState);
  if (automation.notify.webhookUrl && shouldNotifyAutomation(automation.notify.on, automation.lastStatus, run.status)) {
    await postNotification({ webhookUrl: automation.notify.webhookUrl, text: notificationText(automation, run) });
  }
  return recorded;
}

const MAX_PER_TICK = 10;

/** Runs every due scheduled automation, most overdue first. */
export async function tickAutomations(now = new Date()) {
  const due = (await listAutomations())
    .filter((automation) => isDue(automation, now))
    .sort((left, right) => Date.parse(left.lastRunAt ?? "1970") - Date.parse(right.lastRunAt ?? "1970"))
    .slice(0, MAX_PER_TICK);
  const fired: Array<{ id: string; status: string }> = [];
  for (const automation of due) {
    const run = await runAutomationNow(automation, "schedule");
    fired.push({ id: automation.id, status: run.status });
  }
  return { firedAt: now.toISOString(), fired };
}
