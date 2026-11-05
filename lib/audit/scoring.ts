import {
  AUDIT_SEVERITIES,
  SEVERITY_WEIGHT,
  type AuditFinding,
  type AuditGrade,
  type AuditSeverity,
} from "./types";

export function countBySeverity(findings: readonly AuditFinding[]): Record<AuditSeverity, number> {
  const counts = Object.fromEntries(AUDIT_SEVERITIES.map((level) => [level, 0])) as Record<
    AuditSeverity,
    number
  >;
  for (const finding of findings) counts[finding.severity] += 1;
  return counts;
}

/**
 * 100 minus weighted findings. Repeats of the same check are discounted so
 * one missing header on forty endpoints does not outweigh a single critical.
 */
export function scoreFindings(findings: readonly AuditFinding[]): number {
  const perCheck = new Map<string, number>();
  let penalty = 0;
  const ordered = [...findings].sort(
    (left, right) => SEVERITY_WEIGHT[right.severity] - SEVERITY_WEIGHT[left.severity]
  );
  for (const finding of ordered) {
    const key = `${finding.checkId}:${finding.severity}`;
    const seen = perCheck.get(key) ?? 0;
    perCheck.set(key, seen + 1);
    penalty += SEVERITY_WEIGHT[finding.severity] / (seen + 1);
  }
  return Math.max(0, Math.round(100 - penalty));
}

export function gradeFor(score: number, counts: Record<AuditSeverity, number>): AuditGrade {
  // A critical finding caps the grade no matter how clean the rest is.
  if (counts.critical > 0) return score >= 50 ? "D" : "F";
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 65) return "C";
  if (score >= 50) return "D";
  return "F";
}

export function severityRank(severity: AuditSeverity): number {
  return AUDIT_SEVERITIES.indexOf(severity);
}

export function sortFindings(findings: readonly AuditFinding[]): AuditFinding[] {
  return [...findings].sort(
    (left, right) =>
      severityRank(left.severity) - severityRank(right.severity) ||
      left.checkId.localeCompare(right.checkId) ||
      left.target.localeCompare(right.target)
  );
}
