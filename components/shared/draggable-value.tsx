"use client";

import { GripVertical } from "lucide-react";
import type { BindingSource } from "@/lib/stores/bindings-store";
import { cn } from "@/lib/utils";
import { DragSource } from "./dnd-wrappers";

/** A single draggable scalar (auto-read values, tx hashes). */
export function DraggableValue({
  source,
  value,
  display,
  className,
}: {
  source: BindingSource;
  value: unknown;
  display?: string;
  className?: string;
}) {
  return (
    <DragSource source={source} value={value} className="inline-block max-w-full">
      <span
        className={cn(
          "inline-flex max-w-full items-center gap-1 rounded-md border bg-card px-1.5 py-0.5 font-mono text-xs transition-colors duration-150 hover:border-brass/50",
          className
        )}
      >
        <GripVertical className="size-3 shrink-0 text-muted-foreground" />
        <span className="truncate">{display ?? String(value)}</span>
      </span>
    </DragSource>
  );
}
