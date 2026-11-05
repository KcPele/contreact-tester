import { mapLimited } from "../budgeted-prober";
import { stableId } from "../finding-id";
import { countBySeverity, gradeFor, scoreFindings, sortFindings } from "../scoring";
import type { AuditFinding, AuditReport, AuditSeverity } from "../types";
import { parseLockfile } from "./lockfile";
import type { OsvClient, OsvVulnerability } from "./osv";

const MAX_DETAILS = 150;

function severityOf(vulnerability: OsvVulnerability): AuditSeverity {
  switch (vulnerability.database_specific?.severity?.toUpperCase()) {
    case "CRITICAL": return "critical";
    case "HIGH": return "high";
    case "MODERATE":
    case "MEDIUM": return "medium";
    case "LOW": return "low";
    default: return "medium";
  }
}

function fixedVersion(vulnerability: OsvVulnerability, name: string): string | undefined {
  const fixes = (vulnerability.affected ?? [])
    .filter((entry) => entry.package?.name === name)
    .flatMap((entry) => entry.ranges ?? [])
    .flatMap((range) => range.events ?? [])
    .map((event) => event.fixed)
    .filter((value): value is string => Boolean(value));
  return fixes.sort((left, right) => left.localeCompare(right, undefined, { numeric: true })).at(-1);
}

/** Software composition analysis: known vulnerabilities in locked npm packages. */
export async function runDependencyAudit(input: { text: string; name?: string; osv: OsvClient; now?: () => Date }): Promise<AuditReport> {
  const now = input.now ?? (() => new Date());
  const started = now();
  const lockfile = parseLockfile(input.text);
  const hits = await input.osv.queryBatch(lockfile.packages);
  const ids = [...new Set(hits.flat())].slice(0, MAX_DETAILS);
  const details = new Map<string, OsvVulnerability>();
  await mapLimited(ids, 8, async (id) => {
    const vulnerability = await input.osv.vulnerability(id).catch(() => null);
    if (vulnerability) details.set(id, vulnerability);
  });

  const findings: AuditFinding[] = [];
  lockfile.packages.forEach((entry, index) => {
    for (const id of hits[index] ?? []) {
      const vulnerability = details.get(id);
      const fixed = vulnerability ? fixedVersion(vulnerability, entry.name) : undefined;
      const cve = vulnerability?.aliases?.find((alias) => alias.startsWith("CVE-"));
      const target = `${entry.name}@${entry.version}`;
      const title = `${entry.name}: ${vulnerability?.summary ?? id}`;
      findings.push({
        id: stableId("dependency", target, id),
        checkId: "known-vulnerabilities",
        title,
        severity: vulnerability ? severityOf(vulnerability) : "medium",
        confidence: lockfile.approximate ? "likely" : "confirmed",
        owasp: "A06:2021 Vulnerable and Outdated Components",
        ...(vulnerability?.database_specific?.cwe_ids?.[0] ? { cwe: vulnerability.database_specific.cwe_ids[0] } : {}),
        target,
        detail: `${id}${cve ? ` (${cve})` : ""}${vulnerability?.details ? ` — ${vulnerability.details.slice(0, 280)}` : ""}`,
        evidence: `https://osv.dev/vulnerability/${id}`,
        remediation: fixed ? `Upgrade ${entry.name} to ${fixed} or later.` : `No fixed release is published; consider replacing ${entry.name} or mitigating.`,
      });
    }
  });

  const list = sortFindings(findings);
  const counts = countBySeverity(list);
  const score = scoreFindings(list);
  const finished = now();
  const vulnerablePackages = new Set(list.map((finding) => finding.target)).size;
  return {
    schemaVersion: 1,
    id: `deps-${started.getTime().toString(36)}-${stableId(input.text.slice(0, 2_000))}`,
    kind: "dependencies",
    name: input.name ?? "Dependency audit",
    subject: `${lockfile.format} · ${lockfile.packages.length} packages`,
    startedAt: started.toISOString(),
    finishedAt: finished.toISOString(),
    durationMs: finished.getTime() - started.getTime(),
    targets: lockfile.packages.length,
    requestsSent: Math.ceil(lockfile.packages.length / 500) + ids.length,
    findings: list,
    checks: [{ checkId: "known-vulnerabilities", label: "Known vulnerabilities (OSV.dev)", status: list.length ? "failed" : "passed", findings: list.length }],
    counts,
    score,
    grade: gradeFor(score, counts),
    facts: {
      lockfile: lockfile.format,
      packages: String(lockfile.packages.length),
      vulnerablePackages: String(vulnerablePackages),
      ...(lockfile.approximate ? { note: "package.json ranges were reduced to their minimum version; upload a lockfile for exact results" } : {}),
    },
  };
}
