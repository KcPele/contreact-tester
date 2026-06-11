"use client";

import { Braces, Brackets, GripVertical } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { BindingSource } from "@/lib/stores/bindings-store";
import { cn } from "@/lib/utils";
import {
  flattenResponse,
  type ResponseLeaf,
} from "@/components/backend-panel/utils/response-paths";
import { DragSource } from "./dnd-wrappers";

/**
 * Draggable JSON tree: every primitive leaf (and, optionally, every branch)
 * can be dragged onto any DropTarget in the app. `source` identifies where
 * the data came from (endpoint response or contract result).
 */
export function ValueTree({
  source,
  data,
  onLeafClick,
  includeBranches = true,
}: {
  source: Pick<BindingSource, "kind" | "sourceId">;
  data: unknown;
  /** Optional click handler (auth form uses it to pick the token path). */
  onLeafClick?: (leaf: ResponseLeaf) => void;
  includeBranches?: boolean;
}) {
  const leaves = flattenResponse(data, "", 0, includeBranches);

  if (leaves.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">No fields in this value.</p>
    );
  }

  return (
    <ScrollArea className="max-h-72">
      <ul className="flex flex-col gap-1 pr-2">
        {leaves.map((leaf) => (
          <li key={leaf.path || "(root)"}>
            <DragSource
              source={{ ...source, path: leaf.path }}
              value={leaf.value}
            >
              <div
                className={cn(
                  "flex items-center gap-1.5 rounded-md border bg-card px-2 py-1 transition-colors duration-150 hover:border-brass/50",
                  onLeafClick && "cursor-pointer"
                )}
                onClick={onLeafClick ? () => onLeafClick(leaf) : undefined}
              >
                {leaf.isBranch ? (
                  leaf.kind === "array" ? (
                    <Brackets className="size-3 shrink-0 text-muted-foreground" />
                  ) : (
                    <Braces className="size-3 shrink-0 text-muted-foreground" />
                  )
                ) : (
                  <GripVertical className="size-3 shrink-0 text-muted-foreground" />
                )}
                <span className="shrink-0 font-mono text-[11px] text-brass">
                  {leaf.path || "result"}
                </span>
                <span className="truncate font-mono text-[11px] text-muted-foreground">
                  {previewValue(leaf)}
                </span>
              </div>
            </DragSource>
          </li>
        ))}
      </ul>
    </ScrollArea>
  );
}

function previewValue(leaf: ResponseLeaf): string {
  if (leaf.value === null) return "null";
  if (leaf.isBranch) {
    return leaf.kind === "array"
      ? `[${(leaf.value as unknown[]).length} items]`
      : "{…}";
  }
  return String(leaf.value);
}
