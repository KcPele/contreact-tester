"use client";

import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { SpecRefreshSummary } from "@/lib/swagger/refresh";
import { SelectionBox } from "./import-action-list";

type Props = {
  summary: SpecRefreshSummary;
  removeStale: boolean;
  onRemoveStaleChange: (value: boolean) => void;
};

/** What changed upstream since the last import of this spec. */
export function SpecRefreshSummaryBanner({ summary, removeStale, onRemoveStaleChange }: Props) {
  const items = [
    { label: "new", value: summary.added.length, className: "border-success/40 text-success" },
    { label: "changed", value: summary.changed.length, className: "border-info/40 text-info" },
    { label: "unchanged", value: summary.unchanged.length, className: "text-muted-foreground" },
    { label: "conflicts", value: summary.conflicts.length, className: "border-warning/40 text-warning" },
    { label: "removed upstream", value: summary.removed.length, className: "border-destructive/40 text-destructive" },
  ];
  const upToDate = summary.added.length + summary.changed.length + summary.removed.length === 0;
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        <RefreshCw className="size-4 text-brass" />
        {upToDate ? "Your endpoints match the latest spec." : "Changes since your last import"}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <Badge key={item.label} variant="outline" className={item.className}>
            {item.value} {item.label}
          </Badge>
        ))}
      </div>
      {summary.changed.length ? (
        <p className="text-xs text-muted-foreground">Changed: {summary.changed.slice(0, 6).join(", ")}{summary.changed.length > 6 ? "…" : ""}</p>
      ) : null}
      {summary.removed.length ? (
        <label className="flex items-center gap-2 text-xs">
          <SelectionBox checked={removeStale} label="Remove endpoints no longer in the spec" onChange={onRemoveStaleChange} />
          Remove {summary.removed.length} endpoint(s) the spec no longer describes ({summary.removed.slice(0, 3).map((endpoint) => `${endpoint.method} ${endpoint.url}`).join(", ")}{summary.removed.length > 3 ? "…" : ""})
        </label>
      ) : null}
    </div>
  );
}
