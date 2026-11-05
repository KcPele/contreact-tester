import type { AuditFinding, AuditReport } from "./types";

export type ReportComparison = {
  introduced: AuditFinding[];
  resolved: AuditFinding[];
  persisting: AuditFinding[];
  scoreDelta: number;
};

/** Diff two scans of the same subject by stable finding id. */
export function compareReports(current: AuditReport, previous: AuditReport | undefined): ReportComparison {
  if (!previous) return { introduced: current.findings, resolved: [], persisting: [], scoreDelta: 0 };
  const before = new Set(previous.findings.map((finding) => finding.id));
  const after = new Set(current.findings.map((finding) => finding.id));
  return {
    introduced: current.findings.filter((finding) => !before.has(finding.id)),
    resolved: previous.findings.filter((finding) => !after.has(finding.id)),
    persisting: current.findings.filter((finding) => before.has(finding.id)),
    scoreDelta: current.score - previous.score,
  };
}
