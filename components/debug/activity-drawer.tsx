"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Download, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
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

/** Chronological log of every read / write / play / auth action. */
export function ActivityDrawer({ onClose }: { onClose: () => void }) {
  const entries = useActivityStore((s) => s.entries);
  const clear = useActivityStore((s) => s.clear);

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

  return (
    <Card className="fixed right-6 bottom-6 z-[250] flex max-h-[60vh] w-[420px] flex-col gap-0 py-0 shadow-xl">
      <CardHeader className="shrink-0 border-b !py-3">
        <div className="flex items-center justify-between">
          <CardTitle className="font-heading text-base">
            Activity log
          </CardTitle>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Export activity log"
              className="text-muted-foreground"
              onClick={exportJson}
              disabled={entries.length === 0}
            >
              <Download />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Clear activity log"
              className="text-muted-foreground"
              onClick={clear}
              disabled={entries.length === 0}
            >
              <Trash2 />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Close activity log"
              className="text-muted-foreground"
              onClick={onClose}
            >
              <X />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="min-h-0 flex-1 overflow-hidden !p-0">
        {entries.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            Nothing yet — reads, writes, endpoint plays and auth events land
            here.
          </p>
        ) : (
          <ScrollArea className="h-full max-h-[48vh]">
            <ul className="flex flex-col">
              {entries.map((entry) => (
                <ActivityRow key={entry.id} entry={entry} />
              ))}
            </ul>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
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
