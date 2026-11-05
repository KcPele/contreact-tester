import { CheckCircle2, CircleDashed, TriangleAlert, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { AutomationStatus } from "@/lib/automations/types";
import { cn } from "@/lib/utils";

const STYLE: Record<AutomationStatus | "never", { icon: typeof CheckCircle2; className: string; label: string }> = {
  passed: { icon: CheckCircle2, className: "border-success/30 bg-success/10 text-success", label: "passed" },
  failed: { icon: XCircle, className: "border-destructive/30 bg-destructive/10 text-destructive", label: "failed" },
  error: { icon: TriangleAlert, className: "border-warning/40 bg-warning/10 text-warning", label: "error" },
  never: { icon: CircleDashed, className: "text-muted-foreground", label: "not run" },
};

export function RunStatusBadge({ status }: { status?: AutomationStatus }) {
  const style = STYLE[status ?? "never"];
  const Icon = style.icon;
  return (
    <Badge variant="outline" className={cn("gap-1", style.className)}>
      <Icon className="size-3" /> {style.label}
    </Badge>
  );
}
