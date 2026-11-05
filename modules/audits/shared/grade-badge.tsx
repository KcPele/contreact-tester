import type { AuditGrade } from "@/lib/audit/types";
import { cn } from "@/lib/utils";
import { GRADE_TEXT } from "../utils/severity-styles";

/** Letter grade with the numeric score underneath. */
export function GradeBadge({ grade, score, size = "lg" }: { grade: AuditGrade; score: number; size?: "sm" | "lg" }) {
  return (
    <div className="flex flex-col items-center leading-none">
      <span className={cn("font-heading font-bold", GRADE_TEXT[grade], size === "lg" ? "text-6xl" : "text-2xl")}>{grade}</span>
      <span className={cn("text-muted-foreground", size === "lg" ? "mt-1 text-sm" : "text-xs")}>{score}/100</span>
    </div>
  );
}
