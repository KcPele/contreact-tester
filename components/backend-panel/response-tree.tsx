"use client";

import { useDraggable } from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { flattenResponse, type ResponseLeaf } from "./utils/response-paths";

export function ResponseTree({
  endpointId,
  data,
  onLeafClick,
}: {
  endpointId: string;
  data: unknown;
  /** Optional click handler (used by the auth form to pick the token path). */
  onLeafClick?: (leaf: ResponseLeaf) => void;
}) {
  const leaves = flattenResponse(data);

  if (leaves.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        No fields found in this response.
      </p>
    );
  }

  return (
    <ScrollArea className="max-h-72">
      <ul className="flex flex-col gap-1 pr-2">
        {leaves.map((leaf) => (
          <DraggableLeaf
            key={leaf.path}
            endpointId={endpointId}
            leaf={leaf}
            onLeafClick={onLeafClick}
          />
        ))}
      </ul>
    </ScrollArea>
  );
}

function DraggableLeaf({
  endpointId,
  leaf,
  onLeafClick,
}: {
  endpointId: string;
  leaf: ResponseLeaf;
  onLeafClick?: (leaf: ResponseLeaf) => void;
}) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
    id: `src:${endpointId}:${leaf.path}`,
    data: { endpointId, responsePath: leaf.path, value: leaf.value },
  });

  return (
    <li
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={cn(
        "flex cursor-grab items-center gap-1.5 rounded-md border bg-card px-2 py-1 transition-colors duration-150 select-none hover:border-brass/50",
        isDragging && "opacity-40",
        onLeafClick && "cursor-pointer"
      )}
      onClick={onLeafClick ? () => onLeafClick(leaf) : undefined}
    >
      <GripVertical className="size-3 shrink-0 text-muted-foreground" />
      <span className="shrink-0 font-mono text-[11px] text-brass">
        {leaf.path}
      </span>
      <span className="truncate font-mono text-[11px] text-muted-foreground">
        {leaf.value === null ? "null" : String(leaf.value)}
      </span>
    </li>
  );
}
