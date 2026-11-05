import type { AuditGrade, AuditSeverity } from "@/lib/audit/types";

/** Static class names so Tailwind can see them; colours come from theme tokens. */
export const SEVERITY_BADGE: Record<AuditSeverity, string> = {
  critical: "border-severity-critical/30 bg-severity-critical/12 text-severity-critical",
  high: "border-severity-high/30 bg-severity-high/12 text-severity-high",
  medium: "border-severity-medium/35 bg-severity-medium/14 text-severity-medium",
  low: "border-severity-low/30 bg-severity-low/12 text-severity-low",
  info: "border-severity-info/30 bg-severity-info/12 text-severity-info",
};

export const SEVERITY_FILL: Record<AuditSeverity, string> = {
  critical: "bg-severity-critical",
  high: "bg-severity-high",
  medium: "bg-severity-medium",
  low: "bg-severity-low",
  info: "bg-severity-info",
};

export const SEVERITY_BORDER: Record<AuditSeverity, string> = {
  critical: "border-l-severity-critical",
  high: "border-l-severity-high",
  medium: "border-l-severity-medium",
  low: "border-l-severity-low",
  info: "border-l-severity-info",
};

export const GRADE_TEXT: Record<AuditGrade, string> = {
  A: "text-success",
  B: "text-success",
  C: "text-warning",
  D: "text-severity-high",
  F: "text-severity-critical",
};
