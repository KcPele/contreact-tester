"use client";

import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { CollectionImportState } from "./hooks/use-collection-import";

/** Selectable preview of imported requests. */
export function CollectionImportList({ state }: { state: CollectionImportState }) {
  const allVisibleSelected = state.visible.length > 0 && state.visible.every((item) => state.selected.has(item.request.key));
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm font-medium">
          <Switch size="sm" checked={allVisibleSelected} onCheckedChange={state.toggleAll} aria-label="Select all shown" />
          Select all shown
        </label>
        <div className="flex items-center gap-2">
          <Input value={state.query} onChange={(event) => state.setQuery(event.target.value)} placeholder="Filter" aria-label="Filter requests" className="h-8 w-44" />
          <span className="text-xs text-muted-foreground tabular-nums">{state.selected.size} selected</span>
        </div>
      </div>
      <ul className="max-h-[45vh] min-h-0 divide-y overflow-y-auto rounded-lg border">
        {state.visible.map((item) => (
          <li key={item.request.key}>
            <label className={cn("flex cursor-pointer items-start gap-3 px-3 py-2", item.duplicateOf && "bg-warning/5")}>
              <Switch size="sm" className="mt-0.5" checked={state.selected.has(item.request.key)} onCheckedChange={(checked) => state.toggle(item.request.key, checked)} aria-label={`Import ${item.request.name}`} />
              <Badge variant="outline" className="w-16 shrink-0 justify-center font-mono text-[10px]">{item.request.method}</Badge>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{item.request.name}</span>
                <span className="block truncate font-mono text-xs text-muted-foreground">{item.endpoint.url}</span>
                {item.request.folder ? <span className="block truncate text-[11px] text-muted-foreground">{item.request.folder}</span> : null}
                {item.request.warnings.map((warning) => <span key={warning} className="block text-[11px] text-warning">{warning}</span>)}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                {item.duplicateOf ? <Badge variant="outline" className="border-warning text-[10px] text-warning">exists · update</Badge> : <Badge variant="outline" className="text-[10px]">new</Badge>}
                {item.request.examples.length ? <span className="text-[10px] text-muted-foreground">{item.request.examples.map((example) => example.status).join(", ")}</span> : null}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
