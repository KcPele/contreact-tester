import { budgetedProber, mapLimited } from "./budgeted-prober";
import { AUTH_HEADER, SAFE_METHODS, type BackendCheck } from "./checks/context";
import { BACKEND_CHECKS, DEFAULT_BACKEND_CHECKS } from "./checks/registry";
import { stableId } from "./finding-id";
import { countBySeverity, gradeFor, scoreFindings, sortFindings } from "./scoring";
import type { AuditFinding, AuditReport, CheckSummary, Prober, ScanTarget } from "./types";

export type BackendScanInput = {
  name: string;
  subject: string;
  targets: readonly ScanTarget[];
  checkIds?: readonly string[];
  prober: Prober;
  maxRequests?: number;
  concurrency?: number;
  now?: () => Date;
};

function describe(target: ScanTarget): string {
  return `${target.method.toUpperCase()} ${target.url}`;
}

/**
 * Scans each target with the selected checks.
 *
 * Mutating methods (POST/PUT/PATCH/DELETE) are never replayed: their baseline
 * is an OPTIONS request and only passive or preflight checks run. That keeps a
 * scan from creating, changing or deleting data on the system it audits.
 */
export async function runBackendScan(input: BackendScanInput): Promise<AuditReport> {
  const now = input.now ?? (() => new Date());
  const started = now();
  const selected: BackendCheck[] = BACKEND_CHECKS.filter((check) =>
    (input.checkIds ?? DEFAULT_BACKEND_CHECKS).includes(check.id)
  );
  const budget = budgetedProber(input.prober, input.maxRequests ?? 400);
  const findings = new Map<string, AuditFinding>();
  const tallies = new Map<string, { findings: number; errors: number; ran: number }>();
  const facts: Record<string, string> = {};
  let unreachable = 0;

  await mapLimited(input.targets, input.concurrency ?? 3, async (target) => {
    const method = target.method.toUpperCase();
    const safeMethod = SAFE_METHODS.has(method);
    const baseline = await budget.send({
      method: safeMethod ? method : "OPTIONS",
      url: target.url,
      headers: target.headers,
    });
    if (baseline.error) {
      unreachable += 1;
      return;
    }
    const server = baseline.headers.server ?? baseline.headers["x-powered-by"];
    if (server && !facts.server) facts.server = server;

    const authHeaders = Object.fromEntries(
      Object.entries(target.headers ?? {}).filter(([name]) => AUTH_HEADER.test(name))
    );
    for (const check of selected) {
      const tally = tallies.get(check.id) ?? { findings: 0, errors: 0, ran: 0 };
      tallies.set(check.id, tally);
      try {
        const results = await check.run({
          target: { ...target, method },
          baseline,
          send: budget.send,
          authHeaders,
          safeMethod,
        });
        tally.ran += 1;
        for (const result of results) {
          const where = describe({ ...target, method });
          const id = stableId(check.id, where, result.title);
          if (findings.has(id)) continue;
          findings.set(id, { id, checkId: check.id, target: where, ...result });
          tally.findings += 1;
        }
      } catch {
        tally.errors += 1;
      }
    }
  });

  const checks: CheckSummary[] = selected.map((check) => {
    const tally = tallies.get(check.id);
    if (!tally || tally.ran + tally.errors === 0) {
      return { checkId: check.id, label: check.label, status: "skipped", findings: 0, note: "No reachable target." };
    }
    if (tally.ran === 0) return { checkId: check.id, label: check.label, status: "error", findings: 0 };
    return {
      checkId: check.id,
      label: check.label,
      status: tally.findings > 0 ? "failed" : "passed",
      findings: tally.findings,
      ...(tally.errors ? { note: `${tally.errors} target(s) errored.` } : {}),
    };
  });

  const list = sortFindings([...findings.values()]);
  const counts = countBySeverity(list);
  const score = scoreFindings(list);
  const finished = now();
  if (unreachable) facts.unreachable = `${unreachable} of ${input.targets.length} target(s)`;

  return {
    schemaVersion: 1,
    id: `scan-${started.getTime().toString(36)}-${stableId(input.subject, String(input.targets.length))}`,
    kind: "backend",
    name: input.name,
    subject: input.subject,
    startedAt: started.toISOString(),
    finishedAt: finished.toISOString(),
    durationMs: finished.getTime() - started.getTime(),
    targets: input.targets.length,
    requestsSent: budget.count(),
    findings: list,
    checks,
    counts,
    score,
    grade: gradeFor(score, counts),
    facts,
  };
}
