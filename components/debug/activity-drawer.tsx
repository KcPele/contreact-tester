"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronRight, Download, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FloatingPanel } from "@/components/panels/floating-panel";
import { usePanelsStore } from "@/lib/stores/panels-store";
import {
  useActivityStore,
  type ActivityEntry,
} from "@/lib/stores/activity-store";
import { stringifyResult } from "@/components/contract/utils/format-result";
import { cn } from "@/lib/utils";

const KIND_STYLE: Record<ActivityEntry["kind"], string> = {
  read: "bg-secondary text-secondary-foreground",
  write: "bg-primary text-primary-foreground",
  play: "border-brass/40 bg-brass/10 text-brass",
  auth: "bg-muted text-muted-foreground",
  estimate: "bg-muted text-muted-foreground",
};

/**
 * Chronological log of every read / write / play / auth action — a regular
 * floating panel (panels-store z ordering, click-to-front, persisted rect),
 * portaled to <body> because the header trigger has backdrop-blur.
 */
export function ActivityDrawer() {
  const panel = usePanelsStore((s) => s.panels.activity);
  const entries = useActivityStore((s) => s.entries);
  const clear = useActivityStore((s) => s.clear);

  if (!panel) return null;

  function exportJson() {
    const blob = new Blob([stringifyResult(entries)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `activity-log-${new Date().toISOString().slice(0, 19)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Same viewport-fixed offset parent PanelHost provides — FloatingPanel
  // positions absolutely inside it. Without this wrapper the panel would be
  // absolute against the document and scroll with the page / open off-center.
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-50">
    <FloatingPanel
      panel={panel}
      title="Activity log"
      headerActions={
        <>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Export activity log"
            className="text-muted-foreground"
            onClick={exportJson}
            disabled={entries.length === 0}
          >
            <Download />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Clear activity log"
            className="text-muted-foreground"
            onClick={clear}
            disabled={entries.length === 0}
          >
            <Trash2 />
          </Button>
        </>
      }
    >
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing yet — reads, writes, endpoint plays and auth events land
          here.
        </p>
      ) : (
        <ul className="-m-4 flex flex-col">
          {entries.map((entry) => (
            <ActivityRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
    </FloatingPanel>
    </div>,
    document.body
  );
}

function ActivityRow({ entry }: { entry: ActivityEntry }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <li className="border-b last:border-b-0">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted/60"
        onClick={() => setExpanded((v) => !v)}
      >
        {expanded ? (
          <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight className="size-3 shrink-0 text-muted-foreground" />
        )}
        <Badge className={cn("shrink-0 text-[10px]", KIND_STYLE[entry.kind])}>
          {entry.kind}
        </Badge>
        {entry.actorName || entry.actorEmail ? (
          <span className="shrink-0 text-[10px] text-muted-foreground">
            {entry.actorName || entry.actorEmail}
          </span>
        ) : null}
        <span
          className={cn(
            "min-w-0 flex-1 truncate font-mono text-xs",
            !entry.ok && "text-destructive"
          )}
        >
          {entry.label}
        </span>
        <span className="shrink-0 text-[10px] text-muted-foreground">
          {entry.durationMs !== undefined ? `${entry.durationMs}ms · ` : ""}
          {new Date(entry.at).toLocaleTimeString()}
        </span>
      </button>
      {expanded ? (
        <pre className="max-h-48 overflow-auto bg-muted px-3 py-2 font-mono text-[11px] whitespace-pre-wrap break-all">
          {typeof entry.detail === "string"
            ? entry.detail
            : stringifyResult(entry.detail)}
        </pre>
      ) : null}
    </li>
  );
}
